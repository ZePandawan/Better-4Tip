const prisma = require("./database");
const { recordGame } = require("./achievements");
const { getWallet, moveMoney } = require("./wallet");
const buildMessage = require("../games/scratch/message");
const { BOXES, CARDS, createCard, getVisibleBoxes, getWinningSymbol } = require("../games/scratch/rules");
const isPermanentError = require("../utils/isPermanentError");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 10 * 1000;
const SCRATCH_TIMEOUT = 10 * 60 * 1000;

const getExpiry = () => new Date(Date.now() + SCRATCH_TIMEOUT);

const findCard = id => prisma.$transaction(tx => tx.scratchCard.findUnique({ where: { id } }));

// Takes the price and draws the card. Returns the card, or null and the balance if it is too low.
// A member has one card at a time: if one isn't finished, it is returned instead with `isResumed`, and moves to the new message
function buyCard({ guildId, userId, channelId, messageId = null, kind }) {
    return prisma.$transaction(async tx => {
        const { balance } = await getWallet(tx, guildId, userId);
        const where = { guildId_userId: { guildId, userId } };
        const current = await tx.scratchCard.findUnique({ where });
        if (current && !current.finished) {
            const card = await tx.scratchCard.update({ where, data: { channelId, messageId, expiresAt: getExpiry() } });
            // The second click of a double click finds the card of the first one, already in this message
            return { card, isResumed: !messageId || messageId !== current.messageId };
        }
        const { price } = CARDS[kind];
        if (balance < price) return { card: null, balance };

        const { boxes, payout } = createCard(kind);
        if (current) await tx.scratchCard.delete({ where });
        const card = await tx.scratchCard.create({
            data: { guildId, userId, channelId, messageId, kind, price, boxes: JSON.stringify(boxes), payout, expiresAt: getExpiry() },
        });
        await moveMoney(tx, guildId, userId, -price);
        return { card, isResumed: false };
    });
}

// The winnings are only paid here, once the result is known: paid earlier, /tips and /stats would give it away
async function finishCard(tx, card, { scratched, isAbandoned = false }) {
    const { id, guildId, userId, price, payout } = card;
    await moveMoney(tx, guildId, userId, payout);
    const isHighlight = getWinningSymbol(JSON.parse(card.boxes)) === 'panda';
    const unlocked = await recordGame(tx, { guildId, userId, game: 'scratch', stake: price, payout, isHighlight });
    await tx.scratchCard.update({
        where: { id },
        data: { scratched: JSON.stringify(scratched), finished: true, isAbandoned, unlocked: JSON.stringify(unlocked) },
    });
}

// Scratches these boxes. A box already scratched changes nothing, so quick or repeated clicks all count once.
// The card is finished as soon as three identical symbols are visible, or when there is nothing left to scratch
function scratch(id, boxes) {
    return prisma.$transaction(async tx => {
        const card = await tx.scratchCard.findUnique({ where: { id } });
        if (!card || card.finished) return;
        const scratched = [...new Set([...JSON.parse(card.scratched), ...boxes])];
        if (scratched.length === BOXES || getWinningSymbol(getVisibleBoxes(JSON.parse(card.boxes), scratched))) {
            await finishCard(tx, card, { scratched });
            return;
        }
        await tx.scratchCard.update({ where: { id }, data: { scratched: JSON.stringify(scratched), expiresAt: getExpiry() } });
    });
}

function finishAbandoned(id) {
    return prisma.$transaction(async tx => {
        const card = await tx.scratchCard.findUnique({ where: { id } });
        if (!card || card.finished || card.expiresAt > new Date()) return;
        await finishCard(tx, card, { scratched: JSON.parse(card.scratched), isAbandoned: true });
    });
}

// Shows the card as it is now with `edit`, which edits its message
async function displayCard(id, edit) {
    const { card, balance } = await prisma.$transaction(async tx => {
        const card = await tx.scratchCard.findUnique({ where: { id } });
        return { card, balance: card && (await getWallet(tx, card.guildId, card.userId)).balance };
    });
    if (!card) return; // Replaced by a new one in the meantime
    const message = await edit(await buildMessage(card, balance));
    await prisma.$transaction(tx => tx.scratchCard.updateMany({
        where: { id },
        data: { displayed: card.finished, ...(card.messageId ? {} : { channelId: message.channelId, messageId: message.id }) },
    }));
}

// Quick clicks don't wait for each other: while a message is being edited, only the latest request is kept,
// and shows everything scratched up to then. So the edits stay in order, and the last one is always complete
const displays = new Map();
async function refreshMessage(messageId, id, edit) {
    const isRunning = displays.has(messageId);
    displays.set(messageId, { id, edit });
    if (isRunning) return;
    try {
        while (displays.get(messageId)) {
            const next = displays.get(messageId);
            displays.set(messageId, null);
            try {
                await displayCard(next.id, next.edit);
            } catch (error) {
                // A newer request is about to show the card anyway
                if (!displays.get(messageId)) throw error;
                writeLogs(`WARNING scratch card ${next.id} not displayed: ${error.stack || error}`);
            }
        }
    } finally {
        displays.delete(messageId);
    }
}

// Edits the message of a finished card that doesn't show its result yet
async function displayResult(client, id) {
    const card = await findCard(id);
    if (!card?.finished || card.displayed || displays.has(card.messageId)) return;
    try {
        // Without a message ID, the bot stopped before it could post the card
        if (card.messageId) {
            const channel = await client.channels.fetch(card.channelId);
            await refreshMessage(card.messageId, id, payload => channel.messages.edit(card.messageId, payload));
            return;
        }
    } catch (error) {
        // Any other error (network, Discord outage) leaves the message for the next check
        if (!isPermanentError(error)) throw error;
        writeLogs(`WARNING scratch card ${id} not displayed: ${error.stack || error}`);
    }
    await prisma.$transaction(tx => tx.scratchCard.updateMany({ where: { id }, data: { displayed: true } }));
}

async function checkCards(client) {
    const cards = await prisma.$transaction(tx => tx.scratchCard.findMany({
        where: { OR: [{ finished: false, expiresAt: { lte: new Date() } }, { finished: true, displayed: false }] },
        select: { id: true },
    }));
    for (const { id } of cards) {
        try {
            await finishAbandoned(id);
            await displayResult(client, id);
        } catch (error) {
            writeLogs(`ERROR scratch card ${id}: ${error.stack || error}`);
        }
    }
}

async function checkRegularly(client) {
    try {
        await checkCards(client);
    } catch (error) {
        writeLogs(`ERROR scratch cards: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => checkRegularly(client), CHECK_INTERVAL);
}

async function startScratch(client) {
    try {
        // Nobody could scratch while the bot was off, so the cards get their full time again
        await prisma.$transaction(tx => tx.scratchCard.updateMany({ where: { finished: false }, data: { expiresAt: getExpiry() } }));
    } catch (error) {
        writeLogs(`ERROR scratch cards: ${error.stack || error}`);
    }
    await checkRegularly(client);
}

module.exports = { buyCard, checkCards, displayCard, findCard, refreshMessage, scratch, startScratch };
