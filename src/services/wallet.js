const prisma = require("./database");
const { unlockAchievements } = require("./achievements");
const currency = require("../config/currency");
const findLoan = require("../utils/findLoan");

const TIME_ZONE = 'Europe/Paris';

// Money only moves inside prisma.$transaction: transactions run one after the other, so a balance
// read there can't change before it is written. Check everything before the first write.

// Returns the wallet, created on first use
function getWallet(tx, guildId, userId) {
    return tx.wallet.upsert({
        where: { guildId_userId: { guildId, userId } },
        create: {
            userId,
            balance: currency.startingBalance,
            // A wallet needs its Guild row, created here on the first one
            guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
        },
        update: {},
    });
}

// Adds the amount to the balance, or removes it when negative, and returns the new balance
async function moveMoney(tx, guildId, userId, amount) {
    const { balance } = await tx.wallet.update({
        where: { guildId_userId: { guildId, userId } },
        data: { balance: { increment: amount } },
    });
    return balance;
}

// Days in Paris, such as 2026-12-31
const getToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
function getDayBefore(day) {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
}

// Days in a row up to now: a missed day ends the series
function getStreak({ lastDailyOn, dailyStreak }) {
    const today = getToday();
    if (lastDailyOn !== today && lastDailyOn !== getDayBefore(today)) return 0;
    return Math.max(dailyStreak, 1); // The gifts from before the series existed have 0
}

const getDailyAmount = streak => Math.min(currency.dailyAmount + (streak - 1) * currency.dailyStreakBonus, currency.dailyMaxAmount);

// The gift comes back at midnight in Paris. Returns the amount given (0 if it was already claimed), the balance,
// the days in a row, the next amount and the new achievements
function claimDaily(guildId, userId) {
    return prisma.$transaction(async tx => {
        const today = getToday();
        const wallet = await getWallet(tx, guildId, userId);
        const isClaimed = wallet.lastDailyOn === today;
        const streak = isClaimed ? getStreak(wallet) : getStreak(wallet) + 1;
        const nextAmount = getDailyAmount(streak + 1);
        if (isClaimed) return { amount: 0, balance: wallet.balance, streak, nextAmount, unlocked: [] };

        const amount = getDailyAmount(streak);
        const { balance } = await tx.wallet.update({
            where: { guildId_userId: { guildId, userId } },
            data: { balance: { increment: amount }, lastDailyOn: today, dailyStreak: streak },
        });
        return { amount, balance, streak, nextAmount, unlocked: await unlockAchievements(tx, guildId, userId) };
    });
}

// Moves the amount from one member to another. Returns whether it was given, the balance of the giver, and the new achievements of both.
// Refused with the `loan` of the giver if they have one: the money of the bank could otherwise leave for another account
function give(guildId, fromId, toId, amount) {
    return prisma.$transaction(async tx => {
        const { balance } = await getWallet(tx, guildId, fromId);
        const loan = await findLoan(tx, guildId, fromId);
        if (loan) return { isGiven: false, balance, loan };
        if (balance < amount) return { isGiven: false, balance };
        await getWallet(tx, guildId, toId);
        const wallet = await tx.wallet.update({
            where: { guildId_userId: { guildId, userId: fromId } },
            data: { balance: { decrement: amount }, donated: { increment: amount } },
        });
        await moveMoney(tx, guildId, toId, amount);
        return {
            isGiven: true,
            balance: wallet.balance,
            unlocked: await unlockAchievements(tx, guildId, fromId),
            receiverUnlocked: await unlockAchievements(tx, guildId, toId),
        };
    });
}

// Every wallet of the server, the richest first. What is owed to the bank is deducted, so nobody climbs by borrowing
function listWallets(guildId) {
    return prisma.$transaction(async tx => {
        const wallets = await tx.wallet.findMany({ where: { guildId }, orderBy: { userId: 'asc' }, select: { userId: true, balance: true } });
        const loans = await tx.loan.findMany({ where: { guildId, remaining: { gt: 0 } } });
        const debts = new Map(loans.map(({ userId, remaining }) => [userId, remaining]));
        return wallets
            .map(({ userId, balance }) => ({ userId, balance: balance - (debts.get(userId) ?? 0) }))
            .sort((a, b) => b.balance - a.balance);
    });
}

module.exports = { claimDaily, getStreak, getToday, getWallet, give, listWallets, moveMoney };
