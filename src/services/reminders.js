const { DiscordAPIError, EmbedBuilder, TimestampStyles, time } = require("discord.js");
const prisma = require("./database");
const writeLogs = require("../utils/writeLogs");

const CHECK_INTERVAL = 10 * 1000;
const LATE_AFTER = 60 * 1000; // Beyond this, the reminder also shows when it was due

// Handled reminders not yet marked as sent in the database, so a failed update never posts them twice
const handled = new Set();

// Deleted channel, missing permission...: trying again would fail the same way
function isPermanent(error) {
    return error instanceof DiscordAPIError && [400, 403, 404].includes(error.status);
}

async function postReminder(client, { channelId, userId, message, remindAt }) {
    const channel = await client.channels.fetch(channelId);

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Rappel')
        .setDescription(message)
        .setTimestamp();
    if (Date.now() - remindAt.getTime() > LATE_AFTER) {
        embed.addFields({ name: 'Prévu', value: time(remindAt, TimestampStyles.ShortDateTime) });
    }

    // Mentions in an embed don't notify, so the member is also mentioned in the message
    await channel.send({ content: `<@${userId}>`, embeds: [embed], allowedMentions: { users: [userId] } });
}

async function sendDueReminders(client) {
    const reminders = await prisma.reminder.findMany({
        where: { sent: false, remindAt: { lte: new Date() } },
        orderBy: { remindAt: 'asc' },
    });

    for (const reminder of reminders) {
        const { id } = reminder;
        try {
            if (!handled.has(id)) {
                try {
                    await postReminder(client, reminder);
                } catch (error) {
                    // Any other error (network, Discord outage) leaves the reminder for the next check
                    if (!isPermanent(error)) throw error;
                    writeLogs(`WARNING reminder ${id} abandoned: ${error.stack || error}`);
                }
                handled.add(id);
            }
            await prisma.reminder.update({ where: { id }, data: { sent: true } });
            handled.delete(id);
        } catch (error) {
            writeLogs(`ERROR reminder ${id}: ${error.stack || error}`);
        }
    }
}

// The first check also sends the reminders that came due while the bot was off
async function startReminders(client) {
    try {
        await sendDueReminders(client);
    } catch (error) {
        writeLogs(`ERROR reminders: ${error.stack || error}`);
    }
    // Scheduled once the check is over, so two checks never overlap
    setTimeout(() => startReminders(client), CHECK_INTERVAL);
}

module.exports = startReminders;
