const { EmbedBuilder, TimestampStyles, time } = require("discord.js");
const prisma = require("./database");
const isPermanentError = require("../utils/isPermanentError");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 10 * 1000;
const MENTIONS_PER_MESSAGE = 80; // A message holds 2000 characters, and a mention takes up to 23

// Events announced or abandoned but not yet marked as such in the database, so a failure never announces them twice
const handled = new Set();

// Posts in the channel set with /config, or in the one of the event if it is not set or not usable anymore
async function postFirstMessage(client, { id, channelId, guild }, message) {
    const channelIds = [guild.eventChannelId, channelId].filter(Boolean);
    for (const candidateId of new Set(channelIds)) {
        try {
            const channel = await client.channels.fetch(candidateId);
            await channel.send(message);
            return channel;
        } catch (error) {
            // Any other error (network, Discord outage) leaves the event for the next check
            if (!isPermanentError(error)) throw error;
            writeLogs(`WARNING event ${id} not announced in channel ${candidateId}: ${error.stack || error}`);
        }
    }
    return null;
}

async function announceEvent(client, event) {
    const { id, title, description, startsAt, creatorId, entries } = event;

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle(`C'est l'heure : ${title}`)
        .setDescription(description)
        .addFields(
            { name: 'Date', value: `${time(startsAt, TimestampStyles.LongDateTime)} (${time(startsAt, TimestampStyles.RelativeTime)})` },
            { name: 'Organisateur', value: `<@${creatorId}>` },
        );

    // Mentions in an embed don't notify, so the members registered are mentioned in the message
    const messages = [];
    for (let i = 0; i < entries.length; i += MENTIONS_PER_MESSAGE) {
        const users = entries.slice(i, i + MENTIONS_PER_MESSAGE).map(({ userId }) => userId);
        messages.push({ content: users.map(userId => `<@${userId}>`).join(' '), allowedMentions: { users } });
    }
    const [first, ...others] = messages;

    const channel = await postFirstMessage(client, event, { ...first, embeds: [embed] });
    handled.add(id);
    if (!channel) return;
    for (const message of others) await channel.send(message);
}

async function announceStartedEvents(client) {
    const events = await prisma.event.findMany({
        where: { announced: false, startsAt: { lte: new Date() } },
        orderBy: { startsAt: 'asc' },
        include: { guild: true, entries: { orderBy: { createdAt: 'asc' } } },
    });

    for (const event of events) {
        const { id, entries } = event;
        try {
            // Nobody to mention when nobody registered
            if (!handled.has(id) && entries.length > 0) await announceEvent(client, event);
            await prisma.event.update({ where: { id }, data: { announced: true } });
            handled.delete(id);
        } catch (error) {
            writeLogs(`ERROR event ${id}: ${error.stack || error}`);
        }
    }
}

// The first check also announces the events that started while the bot was off
async function startEvents(client) {
    try {
        await announceStartedEvents(client);
    } catch (error) {
        writeLogs(`ERROR events: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => startEvents(client), CHECK_INTERVAL);
}

module.exports = startEvents;
