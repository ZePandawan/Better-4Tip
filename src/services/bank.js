const { EmbedBuilder, TimestampStyles, time } = require("discord.js");
const bank = require("../config/bank");
const currency = require("../config/currency");
const prisma = require("./database");
const { getWallet, moveMoney } = require("./wallet");
const findLoan = require("../utils/findLoan");
const isPermanentError = require("../utils/isPermanentError");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

// To repay a loan of this amount on time
const getTotal = amount => amount + Math.ceil(amount * bank.interestRate);

// Gives the amount to the member. Returns the new loan and the balance, or the loan already running with `isRefused`
function borrow({ guildId, userId, channelId, amount }) {
    return prisma.$transaction(async tx => {
        await getWallet(tx, guildId, userId);
        const current = await findLoan(tx, guildId, userId);
        if (current) return { loan: current, isRefused: true };

        const dueAt = new Date(Date.now() + bank.loanDays * DAY);
        const data = { channelId, borrowed: amount, remaining: getTotal(amount), penalties: 0, dueAt, collectAt: dueAt, isReminded: false, notice: null };
        const loan = await tx.loan.upsert({
            where: { guildId_userId: { guildId, userId } },
            create: { guildId, userId, ...data },
            update: data,
        });
        return { loan, balance: await moveMoney(tx, guildId, userId, amount), isRefused: false };
    });
}

// Repays this amount, or as much as possible without one. Returns what was paid (0 if the balance is too low), the balance and what is left to repay
function repay(guildId, userId, amount = null) {
    return prisma.$transaction(async tx => {
        const { balance } = await getWallet(tx, guildId, userId);
        const loan = await findLoan(tx, guildId, userId);
        if (!loan) return { loan: null };
        const paid = Math.min(amount ?? balance, loan.remaining);
        if (paid === 0 || balance < paid) return { loan, paid: 0, balance };

        const remaining = loan.remaining - paid;
        const updated = await tx.loan.update({
            where: { guildId_userId: { guildId, userId } },
            // Nothing left to announce once the loan is repaid
            data: { remaining, ...(remaining === 0 ? { notice: null } : {}) },
        });
        return { loan: updated, paid, balance: await moveMoney(tx, guildId, userId, -paid) };
    });
}

function readLoan(guildId, userId) {
    return prisma.$transaction(async tx => ({
        loan: await findLoan(tx, guildId, userId),
        balance: (await getWallet(tx, guildId, userId)).balance,
    }));
}

// Takes what the member owes from the wallet when the loan is due, then each day until it is repaid, after adding the penalty of the day.
// The balance never goes below 0. After a stop of the bot, only one day is counted, since nobody could repay meanwhile
function collect(guildId, userId) {
    return prisma.$transaction(async tx => {
        const loan = await findLoan(tx, guildId, userId);
        if (!loan || loan.collectAt > new Date()) return;
        const { balance } = await getWallet(tx, guildId, userId);
        const isFirst = loan.collectAt.getTime() === loan.dueAt.getTime();
        const maxPenalties = Math.ceil(loan.borrowed * bank.maxLateRate);
        const penalty = isFirst ? 0 : Math.min(Math.ceil(loan.borrowed * bank.lateRate), maxPenalties - loan.penalties);
        const owed = loan.remaining + penalty;
        const taken = Math.min(balance, owed);
        const isRepaid = taken === owed;
        await tx.loan.update({
            where: { guildId_userId: { guildId, userId } },
            data: {
                remaining: owed - taken,
                penalties: loan.penalties + penalty,
                collectAt: new Date(Date.now() + DAY),
                isReminded: true,
                // Only the first and the last time, so a late member isn't mentioned every day
                ...(isFirst || isRepaid ? { notice: JSON.stringify({ type: isRepaid ? 'repaid' : 'late', taken }) } : {}),
            },
        });
        if (taken > 0) await moveMoney(tx, guildId, userId, -taken);
    });
}

const COMMAND = '`/banque rembourser`';

const NOTICES = {
    soon: ({ remaining, dueAt }) => ({
        title: '⏳ Ton prêt arrive à échéance',
        text: `Il te reste **${currency.format(remaining)}** à rembourser avant le ${time(dueAt, TimestampStyles.ShortDateTime)} (${time(dueAt, TimestampStyles.RelativeTime)}), avec ${COMMAND}. Après, la banque se servira dans ton solde.`,
    }),
    repaid: (loan, { taken }) => ({
        title: '🏦 Prêt remboursé',
        text: `La banque a pris **${currency.format(taken)}** sur ton solde. Tu ne lui dois plus rien.`,
    }),
    late: ({ remaining, borrowed }, { taken }) => ({
        title: '🚨 Prêt en retard',
        text: [
            taken > 0 ? `La banque a vidé ton solde (**${currency.format(taken)}**), mais tu lui dois encore **${currency.format(remaining)}**.` : `Ton solde est vide et tu dois encore **${currency.format(remaining)}** à la banque.`,
            `Chaque jour, elle ajoute **${currency.format(Math.ceil(borrowed * bank.lateRate))}** de pénalité (jusqu'à ${currency.format(Math.ceil(borrowed * bank.maxLateRate))} au total) et se sert dans ton solde. La boutique et les dons te sont fermés jusqu'au remboursement, avec ${COMMAND}.`,
        ].join('\n'),
    }),
};

// Mentions the member in the channel where they borrowed
async function postNotice(client, loan) {
    const { guildId, userId, channelId, notice } = loan;
    const details = JSON.parse(notice);
    const { title, text } = NOTICES[details.type](loan, details);
    try {
        const channel = await client.channels.fetch(channelId);
        await channel.send({
            content: `<@${userId}>`,
            embeds: [new EmbedBuilder().setColor("#e8b64c").setTitle(title).setDescription(text)],
            allowedMentions: { users: [userId] },
        });
    } catch (error) {
        // Any other error (network, Discord outage) leaves the message for the next check
        if (!isPermanentError(error)) throw error;
        writeLogs(`WARNING loan of ${userId} on ${guildId} not announced: ${error.stack || error}`);
    }
    // Unless the loan has something new to announce meanwhile
    await prisma.$transaction(tx => tx.loan.updateMany({ where: { guildId, userId, notice }, data: { notice: null } }));
}

async function checkLoans(client) {
    const now = Date.now();
    const due = await prisma.$transaction(tx => tx.loan.findMany({ where: { remaining: { gt: 0 }, collectAt: { lte: new Date(now) } } }));
    for (const { guildId, userId } of due) {
        try {
            await collect(guildId, userId);
        } catch (error) {
            writeLogs(`ERROR loan of ${userId} on ${guildId}: ${error.stack || error}`);
        }
    }

    // One day before the end
    await prisma.$transaction(tx => tx.loan.updateMany({
        where: { remaining: { gt: 0 }, isReminded: false, dueAt: { gt: new Date(now), lte: new Date(now + DAY) } },
        data: { isReminded: true, notice: JSON.stringify({ type: 'soon' }) },
    }));

    for (const loan of await prisma.$transaction(tx => tx.loan.findMany({ where: { notice: { not: null } } }))) {
        try {
            await postNotice(client, loan);
        } catch (error) {
            writeLogs(`ERROR loan of ${loan.userId} on ${loan.guildId}: ${error.stack || error}`);
        }
    }
}

async function startBank(client) {
    try {
        await checkLoans(client);
    } catch (error) {
        writeLogs(`ERROR loans: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => startBank(client), CHECK_INTERVAL);
}

module.exports = { borrow, checkLoans, getTotal, readLoan, repay, startBank };
