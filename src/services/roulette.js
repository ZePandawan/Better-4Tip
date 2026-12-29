const { randomInt } = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");
const prisma = require("./database");
const { recordGame } = require("./achievements");
const { getWallet, moveMoney } = require("./wallet");
const { buildSpinMessage, buildTableMessage } = require("../games/roulette/message");
const { DEFAULT_CHIP, MAX_PLAYERS, MAX_STAKE, getPayout, getStake } = require("../games/roulette/rules");
const { SPIN_DURATION, drawSpin } = require("../games/roulette/spin");
const isPermanentError = require("../utils/isPermanentError");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 1000;
const BETTING_TIME = 60 * 1000; // After the first bet
const RETRY_DELAY = 10 * 1000;
const LOADING_TIME = 1500; // For Discord to show the GIF
const HISTORY_LENGTH = 10;

const getSpinAt = () => new Date(Date.now() + BETTING_TIME);

// Reads the table with its JSON fields decoded. `players` only has the members who bet in this round
async function readTable(tx, where) {
    const row = await tx.rouletteTable.findUnique({ where, include: { players: true } });
    if (!row) return null;
    const members = row.players.map(player => ({
        ...player,
        bets: JSON.parse(player.bets),
        lastBets: JSON.parse(player.lastBets),
        unlocked: JSON.parse(player.unlocked),
    }));
    const players = members.filter(({ bets }) => getStake(bets) > 0).sort((a, b) => a.seat - b.seat);
    return { ...row, history: JSON.parse(row.history), members, players };
}

// Clears the cloth for the next bets
async function startRound(tx, { id, round, players }) {
    for (const { userId, bets } of players) {
        await tx.roulettePlayer.update({
            where: { tableId_userId: { tableId: id, userId } },
            data: { bets: '{}', lastBets: JSON.stringify(bets), isReady: false, unlocked: '[]' },
        });
    }
    await tx.rouletteTable.update({ where: { id }, data: { round: round + 1, spinAt: null, result: null } });
}

// Opens the table of the channel, or finds the one already there. A finished round is replaced by a new one
function openTable(guildId, channelId) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { channelId });
        if (!table) {
            await tx.rouletteTable.create({
                data: { channelId, guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } } },
            });
        } else if (table.result !== null && table.displayed) {
            await startRound(tx, table);
        }
        return readTable(tx, { channelId });
    });
}

// Remembers where the table is shown, and returns the ID of its previous message
function moveTable(id, messageId) {
    return prisma.$transaction(async tx => {
        const previous = await tx.rouletteTable.findUnique({ where: { id } });
        await tx.rouletteTable.update({ where: { id }, data: { messageId } });
        return previous.messageId;
    });
}

// Opens the next round, unless someone already did
function startNextRound(id, round) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        if (table.round === round && table.result !== null && table.displayed) await startRound(tx, table);
    });
}

// Without a row, the member has never played at this table
const getMember = ({ members }, userId) => members.find(member => member.userId === userId) ?? { userId, seat: 0, chip: DEFAULT_CHIP, bets: {}, lastBets: {} };

// Adds bets (amount by key) to the ones of the member and takes them from the wallet: all of them, or none.
// `players` are the members already in this round. Returns why the bets are refused, if they are
async function takeBets(tx, { id, guildId }, players, member, bets) {
    const { userId } = member;
    const current = players.find(player => player.userId === userId)?.bets ?? {};
    const cost = getStake(bets);
    const { balance } = await getWallet(tx, guildId, userId);
    const others = players.filter(player => player.userId !== userId);
    const freeSeats = Array.from({ length: MAX_PLAYERS }, (_, seat) => seat).filter(seat => !others.some(other => other.seat === seat));
    if (freeSeats.length === 0) return { refusal: 'full', balance };
    if (getStake(current) + cost > MAX_STAKE) return { refusal: 'limit', balance, stake: getStake(current) };
    if (balance < cost) return { refusal: 'poor', balance };

    const total = { ...current };
    for (const [key, amount] of Object.entries(bets)) total[key] = (total[key] ?? 0) + amount;
    const data = {
        bets: JSON.stringify(total),
        // The same color as in the previous round, unless someone took it
        seat: freeSeats.includes(member.seat) ? member.seat : freeSeats[0],
        isReady: false,
    };
    await tx.roulettePlayer.upsert({
        where: { tableId_userId: { tableId: id, userId } },
        create: { tableId: id, userId, chip: member.chip, ...data },
        update: data,
    });
    if (players.length === 0) await tx.rouletteTable.update({ where: { id }, data: { spinAt: getSpinAt() } });
    return { balance: await moveMoney(tx, guildId, userId, -cost) };
}

// Without an amount, each bet is worth one chip of the member
function placeBets(id, round, userId, keys, amount = null) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        if (table.round !== round || table.result !== null) return { refusal: 'closed' };
        const member = getMember(table, userId);
        const bets = {};
        for (const key of keys) bets[key] = (bets[key] ?? 0) + (amount ?? member.chip);
        return takeBets(tx, table, table.players, member, bets);
    });
}

// Places the bets of the previous round again. After a result, this also opens the next round
function repeatBets(id, userId) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        const isOver = table.result !== null;
        if (isOver && !table.displayed) return { refusal: 'closed' };
        const member = getMember(table, userId);
        const hasBets = getStake(member.bets) > 0;
        if (!isOver && hasBets) return { refusal: 'alreadyPlaced' };
        const bets = hasBets ? member.bets : member.lastBets;
        if (getStake(bets) === 0) return { refusal: 'nothingToRepeat' };

        // Checked before the next round opens, so a refusal changes nothing
        const { balance } = await getWallet(tx, table.guildId, userId);
        if (balance < getStake(bets)) return { refusal: 'poor', balance };
        if (isOver) await startRound(tx, table);
        return takeBets(tx, table, isOver ? [] : table.players, member, bets);
    });
}

function clearBets(id, round, userId) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        if (table.round !== round || table.result !== null) return { refusal: 'closed' };
        const player = table.players.find(player => player.userId === userId);
        if (!player) return { refusal: 'noBets' };
        await tx.roulettePlayer.update({ where: { tableId_userId: { tableId: id, userId } }, data: { bets: '{}', isReady: false } });
        const others = table.players.filter(other => other !== player);
        if (others.length === 0) await tx.rouletteTable.update({ where: { id }, data: { spinAt: null } });
        // The member who left may have been the last one to wait for
        else if (others.every(({ isReady }) => isReady)) await spin(tx, { ...table, players: others });
        return { balance: await moveMoney(tx, table.guildId, userId, getStake(player.bets)) };
    });
}

function setChip(id, userId, chip) {
    return prisma.$transaction(tx => tx.roulettePlayer.upsert({
        where: { tableId_userId: { tableId: id, userId } },
        create: { tableId: id, userId, chip },
        update: { chip },
    }));
}

// Draws the number and pays the winnings together: both happen, or none
async function spin(tx, { id, guildId, players, history }) {
    const result = randomInt(37);
    await tx.rouletteTable.update({
        where: { id },
        data: { result, spinAt: null, displayed: false, history: JSON.stringify([result, ...history].slice(0, HISTORY_LENGTH)) },
    });
    for (const { userId, bets } of players) {
        const payout = getPayout(bets, result);
        if (payout > 0) await moveMoney(tx, guildId, userId, payout);
        const isHighlight = String(result) in bets; // A bet on this number alone
        const unlocked = await recordGame(tx, { guildId, userId, game: 'roulette', stake: getStake(bets), payout, isHighlight });
        await tx.roulettePlayer.update({ where: { tableId_userId: { tableId: id, userId } }, data: { unlocked: JSON.stringify(unlocked) } });
    }
}

// The wheel spins as soon as every member who bet is ready
function setReady(id, round, userId) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        if (table.round !== round || table.result !== null) return { refusal: 'closed' };
        const player = table.players.find(player => player.userId === userId);
        if (!player) return { refusal: 'noBets' };
        await tx.roulettePlayer.update({ where: { tableId_userId: { tableId: id, userId } }, data: { isReady: true } });
        if (table.players.every(other => other === player || other.isReady)) await spin(tx, table);
        return {};
    });
}

function spinIfDue(id) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        if (table?.result === null && table.spinAt && table.spinAt <= new Date()) await spin(tx, table);
    });
}

// Reads the table to show it, with the balance of the members who bet
function readDisplay(id) {
    return prisma.$transaction(async tx => {
        const table = await readTable(tx, { id });
        for (const player of table?.players ?? []) player.balance = (await getWallet(tx, table.guildId, player.userId)).balance;
        return table;
    });
}

const markDisplayed = id => prisma.$transaction(tx => tx.rouletteTable.update({ where: { id }, data: { displayed: true } }));

async function showTable(client, id) {
    const table = await readDisplay(id);
    // Without a message ID, the bot stopped before it could post the table
    if (!table?.messageId) {
        if (table && !table.displayed) await markDisplayed(id);
        return;
    }
    const isSpinning = table.result !== null && !table.displayed;
    try {
        const channel = await client.channels.fetch(table.channelId);
        const edit = payload => channel.messages.edit(table.messageId, payload);
        if (isSpinning) {
            // The GIF is drawn while the members see that the bets are closed
            const [gif] = await Promise.all([drawSpin(table.result), edit(await buildTableMessage(table, { isClosing: true }))]);
            await edit(buildSpinMessage(table, gif));
            await sleep(SPIN_DURATION + LOADING_TIME);
        }
        await edit(await buildTableMessage(table));
    } catch (error) {
        // Any other error (network, Discord outage) leaves the result for the next check
        if (!isPermanentError(error)) throw error;
        writeLogs(`WARNING roulette ${id} not displayed: ${error.stack || error}`);
    }
    if (isSpinning) await markDisplayed(id);
}

// Tables being shown, with whether they changed meanwhile, and when to try again after an error
const displays = new Map();
const retries = new Map();

// Updates the message of the table. Quick bets are shown together, so Discord doesn't slow the bot down
async function displayTable(client, id) {
    if (displays.has(id)) {
        displays.set(id, true);
        return;
    }
    try {
        do {
            displays.set(id, false);
            await showTable(client, id);
        } while (displays.get(id));
        retries.delete(id);
    } catch (error) {
        retries.set(id, Date.now() + RETRY_DELAY);
        writeLogs(`ERROR roulette ${id}: ${error.stack || error}`);
    } finally {
        displays.delete(id);
    }
}

async function checkTables(client) {
    const tables = await prisma.rouletteTable.findMany({
        where: { OR: [{ result: null, spinAt: { lte: new Date() } }, { displayed: false }] },
        select: { id: true },
    });
    for (const { id } of tables) {
        try {
            await spinIfDue(id);
        } catch (error) {
            writeLogs(`ERROR roulette ${id}: ${error.stack || error}`);
            continue;
        }
        // Not awaited, so a spinning wheel doesn't hold the other tables
        if (!displays.has(id) && Date.now() >= (retries.get(id) ?? 0)) displayTable(client, id);
    }
}

async function checkRegularly(client) {
    try {
        await checkTables(client);
    } catch (error) {
        writeLogs(`ERROR roulette: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => checkRegularly(client), CHECK_INTERVAL);
}

async function startRoulette(client) {
    try {
        // Nobody could bet while the bot was off, so the open rounds get their full time again
        const where = { result: null, spinAt: { not: null } };
        const tables = await prisma.rouletteTable.findMany({ where, select: { id: true } });
        await prisma.$transaction(tx => tx.rouletteTable.updateMany({ where, data: { spinAt: getSpinAt() } }));
        for (const { id } of tables) displayTable(client, id);
    } catch (error) {
        writeLogs(`ERROR roulette: ${error.stack || error}`);
    }
    await checkRegularly(client);
}

module.exports = { checkTables, clearBets, displayTable, getMember, moveTable, openTable, placeBets, readDisplay, repeatBets, setChip, setReady, startNextRound, startRoulette };
