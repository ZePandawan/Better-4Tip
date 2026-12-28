const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, TimestampStyles, time } = require("discord.js");
const prisma = require("../services/database");
const parseDate = require("../utils/parseDate");
const writeLogs = require("../utils/writeLogs");

const UNITS = {
    minutes: 60 * 1000,
    heures: 60 * 60 * 1000,
    jours: 24 * 60 * 60 * 1000,
};
const MAX_DELAY = 365 * UNITS.jours;

// Shared by both subcommands
const addMessageOption = option => option
    .setName('message')
    .setDescription('Ce que le bot doit te rappeler')
    .setMaxLength(1000) // An embed field holds 1024 characters
    .setRequired(true);

exports.data = new SlashCommandBuilder()
    .setName('remind')
    .setDescription('Programme un rappel dans ce salon')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(subcommand => subcommand
        .setName('dans')
        .setDescription('Programme un rappel après une durée')
        .addIntegerOption(option => option
            .setName('duree')
            .setDescription("Dans combien de temps, dans l'unité choisie (365 jours maximum)")
            .setMinValue(1)
            .setMaxValue(MAX_DELAY / UNITS.minutes)
            .setRequired(true))
        .addStringOption(option => option
            .setName('unite')
            .setDescription("L'unité de la durée")
            .addChoices(Object.keys(UNITS).map(unit => ({ name: unit, value: unit })))
            .setRequired(true))
        .addStringOption(addMessageOption))
    .addSubcommand(subcommand => subcommand
        .setName('date')
        .setDescription('Programme un rappel à une date et une heure précises')
        .addStringOption(option => option
            .setName('jour')
            .setDescription('Le jour du rappel : 31/12 ou 31/12/2027 (365 jours maximum)')
            .setRequired(true))
        .addStringOption(option => option
            .setName('heure')
            .setDescription("L'heure du rappel, à l'heure de Paris : 18:30, 18h30 ou 18h")
            .setRequired(true))
        .addStringOption(addMessageOption));

// Returns when the reminder is due, or null if the date typed is not valid
function getRemindAt({ options }) {
    if (options.getSubcommand() === 'date') return parseDate(options.getString('jour'), options.getString('heure'));
    return new Date(Date.now() + options.getInteger('duree') * UNITS[options.getString('unite')]);
}

// Returns why the reminder can't be scheduled, or null if it can
function getRefusal({ appPermissions, channel }, remindAt) {
    if (!remindAt) return "Cette date ou cette heure n'est pas valide. Écris le jour comme 31/12 ou 31/12/2027, et l'heure comme 18:30 ou 18h30.";
    const delay = remindAt.getTime() - Date.now();
    if (delay <= 0) return `Cette date est déjà passée : ${time(remindAt, TimestampStyles.ShortDateTime)}.`;
    if (delay > MAX_DELAY) return "Le rappel ne peut pas être dans plus de 365 jours.";

    // The bot answers a command without these permissions, but needs them to post the reminder later
    if (!appPermissions.has(PermissionFlagsBits.ViewChannel)) {
        return "Il me manque la permission « Voir le salon » ici.";
    }
    if (channel?.isThread()) {
        if (!appPermissions.has(PermissionFlagsBits.SendMessagesInThreads)) {
            return "Il me manque la permission « Envoyer des messages dans les fils » ici.";
        }
    } else if (!appPermissions.has(PermissionFlagsBits.SendMessages)) {
        return "Il me manque la permission « Envoyer des messages » dans ce salon.";
    }
    if (!appPermissions.has(PermissionFlagsBits.EmbedLinks)) {
        return "Il me manque la permission « Intégrer des liens » dans ce salon.";
    }
    return null;
}

exports.run = async (client, interaction) => {
    const message = interaction.options.getString('message');
    const { guildId, channelId } = interaction;

    const remindAt = getRemindAt(interaction);
    const refusal = getRefusal(interaction, remindAt);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    try {
        // Sent later by src/services/reminders.js
        await prisma.reminder.create({
            data: {
                channelId,
                userId: interaction.user.id,
                message,
                remindAt,
                // A reminder needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
        });
    } catch (error) {
        writeLogs(`ERROR /remind: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Rappel programmé')
        .addFields(
            { name: 'Date', value: `${time(remindAt, TimestampStyles.ShortDateTime)} (${time(remindAt, TimestampStyles.RelativeTime)})` },
            { name: 'Message', value: message },
        )
        .setFooter({ text: 'Je te mentionnerai dans ce salon' })
        .setTimestamp();

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
};
