const { setTimeout: sleep } = require("node:timers/promises");
const prisma = require("./database");
const { recordGame } = require("./achievements");
const { getWallet, moveMoney } = require("./wallet");
const buildMessage = require("../games/blackjack/message");
const rules = require("../games/blackjack/rules");
const isPermanentError = require("../utils/isPermanentError");
const runOnce = require("../utils/runAlone");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 10 * 1000;
const MOVE_TIMEOUT = 5 * 60 * 1000;
const REVEAL_DELAY = 1000;

// A member has one game played or displayed at a time, so two quick clicks never mix. Returns false if one is already running
const runAlone = (guildId, userId, task) => runOnce(`blackjack:${guildId}:${userId}`, task);

const getExpiry = () => new Date(Date.now() + MOVE_TIMEOUT);

// Adds the game to the statistics once it is over. The new achievements are saved with it, to be shown with the result
async function recordResult(tx, game) {
    if (!game.finished) return game;
    const state = JSON.parse(game.state);
    const unlocked = await recordGame(tx, {
        guildId: game.guildId,
        userId: game.userId,
        game: 'blackjack',
        stake: rules.getStake(state),
        payout: rules.getTotalPayout(state),
        isHighlight: rules.isNatural(state.hands[0]),
    });
    if (unlocked.length === 0) return game;
    return tx.blackjackGame.update({ where: { id: game.id }, data: { state: JSON.stringify({ ...state, unlocked }) } });
}

// Takes the bets and deals the cards. `sideBets` is the amount by key of SIDE_BETS. Returns the game and the balance, or the balance alone if it is too low.
// A member has one game at a time: if one is running, it is returned instead with `isResumed`
function startGame({ guildId, userId, channelId, messageId = null, bet, sideBets = {} }) {
    return prisma.$transaction(async tx => {
        const { balance, cardBack } = await getWallet(tx, guildId, userId);
        const where = { guildId_userId: { guildId, userId } };
        const current = await tx.blackjackGame.findUnique({ where });
        if (current && !current.finished) return { game: current, balance, isResumed: true };
        const stake = Object.values(sideBets).reduce((sum, amount) => sum + amount, bet);
        if (balance < stake) return { game: null, balance };

        const state = { ...rules.createGame(bet, sideBets), cardBack };
        if (current) await tx.blackjackGame.delete({ where });
        const game = await tx.blackjackGame.create({
            data: { guildId, userId, channelId, messageId, bet, state: JSON.stringify(state), finished: state.phase === 'over', expiresAt: getExpiry() },
        });
        const newBalance = await moveMoney(tx, guildId, userId, rules.getTotalPayout(state) - stake);
        return { game: await recordResult(tx, game), balance: newBalance, isResumed: false };
    });
}

// Saves the new state and moves the money together: both happen, or none
async function saveState(tx, game, previous, state) {
    const { id, guildId, userId, version } = game;
    const cost = rules.getStake(state) - rules.getStake(previous);
    const payout = rules.getTotalPayout(state) - rules.getTotalPayout(previous); // The side bets are already paid
    const updated = await tx.blackjackGame.update({
        where: { id },
        data: { state: JSON.stringify(state), version: version + 1, finished: state.phase === 'over', expiresAt: getExpiry() },
    });
    const balance = await moveMoney(tx, guildId, userId, payout - cost);
    return { game: await recordResult(tx, updated), balance };
}

// Plays the move if the button is up to date and the member can pay for it. Returns the game as it is now
function playMove(id, version, name) {
    return prisma.$transaction(async tx => {
        const game = await tx.blackjackGame.findUnique({ where: { id } });
        if (!game) return { game: null, isPlayed: false };
        const { balance } = await getWallet(tx, game.guildId, game.userId);
        const state = JSON.parse(game.state);
        const move = rules.getMoves(state).find(move => move.name === name);
        if (game.version !== version || !move || balance < move.cost) return { game, balance, isPlayed: false };
        return { ...await saveState(tx, game, state, rules.play(state, name)), isPlayed: true };
    });
}

// Shows the game with `edit`, which edits its message. The dealer's cards are revealed one by one with `isRevealed`
async function displayGame({ game, balance }, edit, { isRevealed = false } = {}) {
    if (game.finished && isRevealed) {
        const { dealer } = JSON.parse(game.state);
        for (let shown = 1; shown <= dealer.length; shown++) {
            await edit(await buildMessage(game, balance, shown));
            await sleep(REVEAL_DELAY);
        }
    }
    const message = await edit(await buildMessage(game, balance));
    await prisma.blackjackGame.updateMany({
        where: { id: game.id },
        data: { channelId: message.channelId, messageId: message.id, displayed: game.finished },
    });
}

function finishAbandoned(id) {
    return prisma.$transaction(async tx => {
        const game = await tx.blackjackGame.findUnique({ where: { id } });
        if (!game || game.finished || game.expiresAt > new Date()) return;
        const state = JSON.parse(game.state);
        await saveState(tx, game, state, rules.abandon(state));
    });
}

// Edits the message of a finished game that doesn't show its result yet
async function displayResult(client, id) {
    const game = await prisma.blackjackGame.findUnique({ where: { id } });
    if (!game?.finished || game.displayed) return;
    try {
        // Without a message ID, the bot stopped before it could post the game
        if (game.messageId) {
            const { guildId, userId, channelId, messageId } = game;
            const { balance } = await prisma.$transaction(tx => getWallet(tx, guildId, userId));
            const channel = await client.channels.fetch(channelId);
            await displayGame({ game, balance }, payload => channel.messages.edit(messageId, payload));
            return;
        }
    } catch (error) {
        // Any other error (network, Discord outage) leaves the message for the next check
        if (!isPermanentError(error)) throw error;
        writeLogs(`WARNING blackjack ${id} not displayed: ${error.stack || error}`);
    }
    await prisma.blackjackGame.updateMany({ where: { id }, data: { displayed: true } });
}

async function checkGames(client) {
    const games = await prisma.blackjackGame.findMany({
        where: { OR: [{ finished: false, expiresAt: { lte: new Date() } }, { finished: true, displayed: false }] },
        select: { id: true, guildId: true, userId: true },
    });
    for (const { id, guildId, userId } of games) {
        try {
            await runAlone(guildId, userId, async () => {
                await finishAbandoned(id);
                await displayResult(client, id);
            });
        } catch (error) {
            writeLogs(`ERROR blackjack ${id}: ${error.stack || error}`);
        }
    }
}

async function checkRegularly(client) {
    try {
        await checkGames(client);
    } catch (error) {
        writeLogs(`ERROR blackjack: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => checkRegularly(client), CHECK_INTERVAL);
}

async function startBlackjack(client) {
    try {
        // Nobody could play while the bot was off, so the running games get their full time again
        await prisma.blackjackGame.updateMany({ where: { finished: false }, data: { expiresAt: getExpiry() } });
    } catch (error) {
        writeLogs(`ERROR blackjack: ${error.stack || error}`);
    }
    await checkRegularly(client);
}

module.exports = { startBlackjack, startGame, playMove, displayGame, runAlone, checkGames };
