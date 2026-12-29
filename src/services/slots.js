const { randomInt } = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");
const prisma = require("./database");
const { recordGame } = require("./achievements");
const { getWallet, moveMoney } = require("./wallet");
const { buildResultMessage, buildSpinMessage } = require("../games/slots/message");
const { JACKPOT_START, REELS, getLine, settle } = require("../games/slots/rules");
const { drawSpin } = require("../games/slots/spin");
const isPermanentError = require("../utils/isPermanentError");
const runAlone = require("../utils/runAlone");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 10 * 1000;
const LOADING_TIME = 1500; // For Discord to show the GIF

// A member has one spin at a time, so quick clicks never mix. Returns false if one is already running
const runSpin = (guildId, userId, task) => runAlone(`slots:${guildId}:${userId}`, task);

// Takes the bet, draws the reels and pays the winnings together: all of it happens, or none. The reels only show it afterwards.
// Returns the spin and the balance, or the balance alone if it is too low
function play({ guildId, userId, channelId, messageId = null, bet }) {
    return prisma.$transaction(async tx => {
        const { balance } = await getWallet(tx, guildId, userId);
        if (balance < bet) return { spin: null, balance };

        // Two members who win at the same time are paid one after the other, each from what the jackpot holds then
        const { amount } = await tx.slotJackpot.upsert({ where: { guildId }, create: { guildId, amount: JACKPOT_START }, update: {} });
        const stops = REELS.map(reel => randomInt(reel.length));
        const { payout, jackpot } = settle(stops, bet, amount);
        await tx.slotJackpot.update({ where: { guildId }, data: { amount: jackpot } });
        const newBalance = await moveMoney(tx, guildId, userId, payout - bet);
        const isHighlight = Boolean(getLine(stops)?.hasJackpot);
        const unlocked = await recordGame(tx, { guildId, userId, game: 'slots', stake: bet, payout, isHighlight });
        const spin = await tx.slotSpin.create({
            data: { guildId, userId, channelId, messageId, bet, stops: JSON.stringify(stops), payout, jackpotBefore: amount, jackpotAfter: jackpot, unlocked: JSON.stringify(unlocked) },
        });
        return { spin, balance: newBalance };
    });
}

const forgetSpin = id => prisma.$transaction(tx => tx.slotSpin.deleteMany({ where: { id } }));

// Shows the result with `edit`, which edits the message. The spin is then over, so its row is deleted
async function showResult(spin, edit) {
    const { balance } = await prisma.$transaction(tx => getWallet(tx, spin.guildId, spin.userId));
    await edit(await buildResultMessage(spin, balance));
    await forgetSpin(spin.id);
}

async function displaySpin({ spin, balance }, edit) {
    let animation = null;
    try {
        animation = await drawSpin({ stops: JSON.parse(spin.stops), bet: spin.bet, payout: spin.payout, jackpot: spin.jackpotBefore });
    } catch (error) {
        // The result matters more than the animation
        writeLogs(`ERROR slots ${spin.id} not animated: ${error.stack || error}`);
    }
    if (animation) {
        // The balance already includes the winnings, which would give the result away
        const message = await edit(buildSpinMessage(spin, balance - spin.payout, animation.gif));
        await prisma.$transaction(tx => tx.slotSpin.update({ where: { id: spin.id }, data: { channelId: message.channelId, messageId: message.id } }));
        await sleep(animation.duration + LOADING_TIME);
    }
    await showResult(spin, edit);
}

// Shows the result of a spin that a restart or an error interrupted. It was paid when it was played
async function displayInterrupted(client, id) {
    const spin = await prisma.slotSpin.findUnique({ where: { id } });
    if (!spin) return;
    try {
        // Without a message ID, the bot stopped before it could post the machine
        if (spin.messageId) {
            const channel = await client.channels.fetch(spin.channelId);
            await showResult(spin, payload => channel.messages.edit(spin.messageId, payload));
            return;
        }
    } catch (error) {
        // Any other error (network, Discord outage) leaves the result for the next check
        if (!isPermanentError(error)) throw error;
        writeLogs(`WARNING slots ${id} not displayed: ${error.stack || error}`);
    }
    await forgetSpin(id);
}

async function checkSpins(client) {
    for (const { id, guildId, userId } of await prisma.slotSpin.findMany({ orderBy: { id: 'asc' } })) {
        try {
            // The spins being shown right now are skipped
            await runSpin(guildId, userId, () => displayInterrupted(client, id));
        } catch (error) {
            writeLogs(`ERROR slots ${id}: ${error.stack || error}`);
        }
    }
}

async function startSlots(client) {
    try {
        await checkSpins(client);
    } catch (error) {
        writeLogs(`ERROR slots: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => startSlots(client), CHECK_INTERVAL);
}

module.exports = { checkSpins, displaySpin, play, runSpin, startSlots };
