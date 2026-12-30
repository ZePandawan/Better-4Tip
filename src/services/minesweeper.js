const prisma = require("./database");
const { recordGame } = require("./achievements");
const { getToday, getWallet, moveMoney } = require("./wallet");
const buildMessage = require("../games/minesweeper/message");
const { createGrid, getMiddleZone, getReward, isLost, isWon, playAll } = require("../games/minesweeper/rules");
const { refresh } = require("../utils/refreshMessage");

// The games are free and wait for as long as the member wants, so nothing has to run in the background

const findGame = id => prisma.$transaction(tx => tx.minesweeperGame.findUnique({ where: { id } }));

// A member has one game at a time: if one isn't finished, it is returned instead with `isResumed`, and moves to the new message
function startGame({ guildId, userId, channelId, messageId = null, level }) {
    return prisma.$transaction(async tx => {
        await getWallet(tx, guildId, userId); // Creates it for the winnings
        const where = { guildId_userId: { guildId, userId } };
        const current = await tx.minesweeperGame.findUnique({ where });
        if (current && !current.result) {
            const game = await tx.minesweeperGame.update({ where, data: { channelId, messageId } });
            // The second click of a double click finds the game of the first one, already in this message
            return { game, isResumed: !messageId || messageId !== current.messageId };
        }
        if (current) await tx.minesweeperGame.delete({ where });
        const grid = createGrid(level);
        const game = await tx.minesweeperGame.create({
            data: { guildId, userId, channelId, messageId, level, grid: JSON.stringify(grid), zone: getMiddleZone(grid) },
        });
        return { game, isResumed: false };
    });
}

// What the member has already won today, all levels together
async function getPaidToday(tx, guildId, userId) {
    const records = await tx.minesweeperRecord.findMany({ where: { guildId, userId, paidOn: getToday() } });
    return records.reduce((sum, { paid }) => sum + paid, 0);
}

// Pays the win, within the daily limit. Returns the amount, and whether it is the best time of the member at this level
async function payWin(tx, { guildId, userId, level }, seconds) {
    const payout = getReward(level, await getPaidToday(tx, guildId, userId));
    await moveMoney(tx, guildId, userId, payout);
    const where = { guildId_userId_level: { guildId, userId, level } };
    const previous = await tx.minesweeperRecord.findUnique({ where });
    const isRecord = !previous || seconds < previous.bestTime;
    const paidOn = getToday();
    const data = {
        bestTime: isRecord ? seconds : previous.bestTime,
        paidOn,
        paid: payout + (previous?.paidOn === paidOn ? previous.paid : 0),
    };
    await tx.minesweeperRecord.upsert({ where, create: { guildId, userId, level, ...data }, update: data });
    return { payout, isRecord };
}

// Ends the game, and returns what changes in its row
async function finishGame(tx, game, result) {
    const { guildId, userId, level } = game;
    const finishedAt = new Date();
    const isWin = result === 'won';
    const seconds = Math.max(1, Math.round((finishedAt - game.startedAt) / 1000));
    const { payout, isRecord } = isWin ? await payWin(tx, game, seconds) : { payout: 0, isRecord: false };
    const unlocked = await recordGame(tx, {
        guildId, userId, game: 'minesweeper', stake: 0, payout, isHighlight: isWin && level === 'expert', outcome: isWin ? 1 : -1,
        feats: isWin && !JSON.parse(game.grid).hasFlagged ? ['noFlag'] : [],
    });
    return { result, finishedAt, payout, isRecord, unlocked: JSON.stringify(unlocked) };
}

// Plays these moves in order. Those that don't make sense anymore change nothing, so quick or repeated clicks are harmless
function playMoves(id, moves) {
    return prisma.$transaction(async tx => {
        const game = await tx.minesweeperGame.findUnique({ where: { id } });
        if (!game || game.result) return;
        const grid = playAll(JSON.parse(game.grid), moves);
        const startedAt = game.startedAt ?? (grid.mines ? new Date() : null);
        const result = isLost(grid) ? 'lost' : isWon(grid) ? 'won' : null;
        const ending = result ? await finishGame(tx, { ...game, grid: JSON.stringify(grid), startedAt }, result) : {};
        await tx.minesweeperGame.update({ where: { id }, data: { grid: JSON.stringify(grid), startedAt, ...ending } });
    });
}

function abandon(id) {
    return prisma.$transaction(async tx => {
        const game = await tx.minesweeperGame.findUnique({ where: { id } });
        if (!game || game.result) return;
        // Without a single dig, it isn't a defeat
        const ending = game.startedAt ? await finishGame(tx, game, 'abandoned') : { result: 'abandoned', finishedAt: new Date() };
        await tx.minesweeperGame.update({ where: { id }, data: ending });
    });
}

// Changes the zone shown on the buttons, or what they do
const changeView = (id, view) => prisma.$transaction(tx => tx.minesweeperGame.updateMany({ where: { id, result: null }, data: view }));

// Shows the game as it is now with `edit`, which edits its message
async function displayGame(id, edit, { isQuitting = false } = {}) {
    const data = await prisma.$transaction(async tx => {
        const game = await tx.minesweeperGame.findUnique({ where: { id } });
        if (!game) return null; // Replaced by a new one in the meantime
        const { guildId, userId, level } = game;
        const { balance } = await getWallet(tx, guildId, userId);
        const reward = getReward(level, await getPaidToday(tx, guildId, userId));
        const record = await tx.minesweeperRecord.findUnique({ where: { guildId_userId_level: { guildId, userId, level } } });
        return { game, balance, reward, bestTime: record?.bestTime ?? null };
    });
    if (!data) return;
    const message = await edit(await buildMessage({ ...data, isQuitting }));
    if (data.game.messageId) return;
    // Only if it is still empty: the member may have moved the game to another message in the meantime
    await prisma.$transaction(tx => tx.minesweeperGame.updateMany({
        where: { id, messageId: null },
        data: { channelId: message.channelId, messageId: message.id },
    }));
}

const refreshGame = (messageId, id, edit, options) => refresh(messageId, () => displayGame(id, edit, options));

module.exports = { abandon, changeView, displayGame, findGame, playMoves, refreshGame, startGame };
