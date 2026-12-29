const { Events } = require("discord.js");
const prisma = require("./database");
const xpConfig = require("../config/xp");
const writeLogs = require("../utils/writeLogs");

const VOICE_INTERVAL = 60 * 1000; // One minute: each check counts as a minute in voice

const NO_XP = { xp: 0, messages: 0, messageXp: 0, voiceMinutes: 0, voiceXp: 0 };

// Members whose messages don't give XP for now
const coolingDown = new Set();

// The level, the XP earned since it was reached, and the XP it takes to reach the next one
function getLevel(xp) {
    let level = 0;
    let current = xp;
    while (current >= xpConfig.getLevelCost(level)) {
        current -= xpConfig.getLevelCost(level);
        level++;
    }
    return { level, current, needed: xpConfig.getLevelCost(level) };
}

// Adds these amounts to the counters of the member. In a transaction, as explained in wallet.js
async function addXp(tx, guildId, userId, { messages = 0, messageXp = 0, voiceMinutes = 0, voiceXp = 0 }) {
    const gains = { xp: messageXp + voiceXp, messages, messageXp, voiceMinutes, voiceXp };
    await tx.memberXp.upsert({
        where: { guildId_userId: { guildId, userId } },
        create: { userId, ...gains, guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } } },
        update: Object.fromEntries(Object.entries(gains).map(([column, increment]) => [column, { increment }])),
    });
}

// Every message counts in the statistics, but only one per cooldown gives XP
async function countMessage({ guildId, author, webhookId, system }) {
    if (!guildId || author.bot || webhookId || system) return;
    const key = `${guildId}:${author.id}`;
    let messageXp = 0;
    if (!coolingDown.has(key)) {
        coolingDown.add(key);
        setTimeout(() => coolingDown.delete(key), xpConfig.messageCooldown);
        const { messageMin, messageMax } = xpConfig;
        messageXp = messageMin + Math.floor(Math.random() * (messageMax - messageMin + 1));
    }
    try {
        await prisma.$transaction(tx => addXp(tx, guildId, author.id, { messages: 1, messageXp }));
    } catch (error) {
        writeLogs(`ERROR xp of a message: ${error.stack || error}`);
    }
}

// The members in voice, without the bots and the AFK channel, and whether they earn XP
async function listVoiceMembers(client, guild) {
    const members = [];
    for (const { id, channelId, deaf } of guild.voiceStates.cache.values()) {
        if (!channelId || channelId === guild.afkChannelId) continue;
        const user = await client.users.fetch(id); // Nearly always in the cache
        if (!user.bot) members.push({ id, channelId, deaf });
    }
    return members.map(({ id, channelId, deaf }) => ({
        id,
        isEarning: !deaf && members.some(other => other.id !== id && other.channelId === channelId),
    }));
}

async function countVoiceMinute(client) {
    for (const guild of client.guilds.cache.values()) {
        if (!guild.available) continue;
        try {
            const members = await listVoiceMembers(client, guild);
            if (members.length === 0) continue;
            await prisma.$transaction(async tx => {
                for (const { id, isEarning } of members) {
                    await addXp(tx, guild.id, id, { voiceMinutes: 1, voiceXp: isEarning ? xpConfig.voicePerMinute : 0 });
                }
            });
        } catch (error) {
            writeLogs(`ERROR xp in voice on ${guild.id}: ${error.stack || error}`);
        }
    }
}

// Looks at who is in voice every minute instead of saving when they joined, so a restart of the bot
// loses one minute at most, and never counts the time it was off
function startXp(client) {
    client.on(Events.MessageCreate, countMessage);
    let isCounting = false;
    setInterval(async () => {
        // Offline, the bot doesn't know who has left
        if (isCounting || !client.isReady()) return;
        isCounting = true;
        await countVoiceMinute(client);
        isCounting = false;
    }, VOICE_INTERVAL);
}

// The statistics of a member, with zeros if they have never earned anything
async function getXp(guildId, userId) {
    const row = await prisma.$transaction(tx => tx.memberXp.findUnique({ where: { guildId_userId: { guildId, userId } } }));
    return row ?? NO_XP;
}

// Every member of the server with XP, the most experienced first
function listXp(guildId) {
    return prisma.$transaction(tx => tx.memberXp.findMany({
        where: { guildId, xp: { gt: 0 } },
        orderBy: [{ xp: 'desc' }, { userId: 'asc' }],
        select: { userId: true, xp: true },
    }));
}

module.exports = { getLevel, getXp, listXp, startXp };
