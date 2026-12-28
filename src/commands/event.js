const { ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, TextInputBuilder, TextInputStyle, TimestampStyles, time } = require("discord.js");
const prisma = require("../services/database");
const getMissingPermission = require("../utils/getMissingPermission");
const parseDate = require("../utils/parseDate");
const writeLogs = require("../utils/writeLogs");

const MAX_FIELD_LENGTH = 1024; // Discord's limit for an embed field
const MENTIONS_PER_MESSAGE = 80; // A message holds 2000 characters, and a mention takes up to 23

// Loads the members registered along with the event, first come first
const WITH_ENTRIES = { entries: { orderBy: { createdAt: 'asc' } } };

exports.data = new SlashCommandBuilder()
    .setName('event')
    .setDescription('Crée un événement avec inscriptions dans ce salon')
    .setContexts(InteractionContextType.Guild)
    .addStringOption(option => option
        .setName('titre')
        .setDescription("Le titre de l'événement")
        .setMaxLength(200) // An embed title holds 256 characters
        .setRequired(true))
    .addStringOption(option => option
        .setName('jour')
        .setDescription("Le jour de l'événement : 31/12 ou 31/12/2027")
        .setRequired(true))
    .addStringOption(option => option
        .setName('heure')
        .setDescription("L'heure de l'événement, à l'heure de Paris : 18:30, 18h30 ou 18h")
        .setRequired(true))
    .addStringOption(option => option
        .setName('description')
        .setDescription("Les détails de l'événement")
        .setMaxLength(2000))
    .addIntegerOption(option => option
        .setName('places')
        .setDescription('Le nombre maximum de participants (illimité si vide)')
        .setMinValue(1)
        .setMaxValue(1000));

// Returns why the event can't be created, or null if it can
function getRefusal(startsAt) {
    if (!startsAt) return "Cette date ou cette heure n'est pas valide. Écris le jour comme 31/12 ou 31/12/2027, et l'heure comme 18:30 ou 18h30.";
    if (startsAt.getTime() <= Date.now()) return `Cette date est déjà passée : ${time(startsAt, TimestampStyles.ShortDateTime)}.`;
    return null;
}

// A long list is cut to fit in the embed field
function formatEntries(entries) {
    if (entries.length === 0) return 'Personne pour le moment';
    const mentions = entries.map(({ userId }) => `<@${userId}>`);
    const full = mentions.join(', ');
    if (full.length <= MAX_FIELD_LENGTH) return full;

    let shown = mentions.length;
    let text;
    do {
        shown--;
        text = `${mentions.slice(0, shown).join(', ')} et ${mentions.length - shown} de plus`;
    } while (text.length > MAX_FIELD_LENGTH);
    return text;
}

function buildEmbed(client, { title, description, startsAt, creatorId, maxParticipants, entries }) {
    const count = maxParticipants ? `${entries.length}/${maxParticipants}` : entries.length;
    return new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle(title)
        .setDescription(description)
        .addFields(
            { name: 'Date', value: `${time(startsAt, TimestampStyles.LongDateTime)} (${time(startsAt, TimestampStyles.RelativeTime)})` },
            { name: 'Organisateur', value: `<@${creatorId}>` },
            { name: `Inscrits (${count})`, value: formatEntries(entries) },
        );
}

// The event ID is in the buttons, so they still work after a restart of the bot
function buildMessage(client, event) {
    const isFull = event.maxParticipants !== null && event.entries.length >= event.maxParticipants;
    const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`event:join:${event.id}`)
            .setLabel(isFull ? 'Complet' : "S'inscrire")
            .setStyle(ButtonStyle.Success)
            .setDisabled(isFull),
        new ButtonBuilder()
            .setCustomId(`event:leave:${event.id}`)
            .setLabel('Se désinscrire')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`event:cancel:${event.id}`)
            .setLabel("Annuler l'événement")
            .setStyle(ButtonStyle.Danger),
    );
    return { embeds: [buildEmbed(client, event)], components: [buttons] };
}

exports.run = async (client, interaction) => {
    const { guildId, channelId, options } = interaction;

    const startsAt = parseDate(options.getString('jour'), options.getString('heure'));
    const refusal = getRefusal(startsAt);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    // The members registered are mentioned here at the start, unless /config sets another channel
    let settings;
    try {
        settings = await prisma.guild.findUnique({ where: { id: guildId } });
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }
    const missingPermission = settings?.eventChannelId ? null : getMissingPermission(interaction);
    if (missingPermission) {
        await interaction.reply({ content: missingPermission, flags: MessageFlags.Ephemeral });
        return;
    }

    let event;
    try {
        // Its start is announced by src/services/events.js
        event = await prisma.event.create({
            data: {
                channelId,
                creatorId: interaction.user.id,
                title: options.getString('titre'),
                description: options.getString('description'),
                startsAt,
                maxParticipants: options.getInteger('places'),
                // An event needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
            include: WITH_ENTRIES,
        });
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }

    await interaction.reply(buildMessage(client, event));
};

async function replyDatabaseError(interaction, error) {
    writeLogs(`ERROR /event: ${error.stack || error}`);
    await interaction.reply({
        content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
        flags: MessageFlags.Ephemeral,
    });
}

// Returns why the member can't be registered, or null once they are
function join(eventId, userId) {
    // In a transaction, so two members can't both take the last place
    return prisma.$transaction(async tx => {
        const event = await tx.event.findUnique({ where: { id: eventId }, include: WITH_ENTRIES });
        if (!event) return "Cet événement n'existe plus.";
        if (event.entries.some(entry => entry.userId === userId)) return "Tu es déjà inscrit à cet événement.";
        if (event.maxParticipants !== null && event.entries.length >= event.maxParticipants) return "Il n'y a plus de place pour cet événement.";
        await tx.eventEntry.create({ data: { eventId, userId } });
        return null;
    });
}

// Returns why the member can't be unregistered, or null once they are
async function leave(eventId, userId) {
    const { count } = await prisma.eventEntry.deleteMany({ where: { eventId, userId } });
    return count === 0 ? "Tu n'es pas inscrit à cet événement." : null;
}

// Asks for a confirmation, since the button is next to the ones everybody uses
function buildCancelModal({ id }) {
    return new ModalBuilder()
        .setCustomId(`event:confirm:${id}`)
        .setTitle("Annuler l'événement")
        .addLabelComponents(new LabelBuilder()
            .setLabel("Raison de l'annulation")
            .setDescription('Facultative, visible par tout le monde. Les inscrits seront mentionnés.')
            .setTextInputComponent(new TextInputBuilder()
                .setCustomId('reason')
                .setStyle(TextInputStyle.Paragraph)
                .setMaxLength(1000) // An embed field holds 1024 characters
                .setRequired(false)));
}

async function publishCancellation(client, interaction, event) {
    const reason = interaction.fields.getTextInputValue('reason').trim();
    const embed = buildEmbed(client, event)
        .setColor("#a80000")
        .setTitle(`[Annulé] ${event.title}`);
    if (reason) embed.addFields({ name: "Raison de l'annulation", value: reason });
    await interaction.update({ embeds: [embed], components: [] });

    // An edited message doesn't notify, so the members registered are mentioned in new ones
    const userIds = event.entries.map(({ userId }) => userId);
    for (let i = 0; i < userIds.length; i += MENTIONS_PER_MESSAGE) {
        const users = userIds.slice(i, i + MENTIONS_PER_MESSAGE);
        await interaction.followUp({
            content: `L'événement ci-dessus est annulé. ${users.map(id => `<@${id}>`).join(' ')}`,
            allowedMentions: { users },
        });
    }
}

// Buttons of the event message, and the form that confirms a cancellation
exports.runComponent = async (client, interaction) => {
    const [, action, id] = interaction.customId.split(':');
    const eventId = Number(id);
    const { user, memberPermissions } = interaction;

    let event;
    let isOver;
    let refusal = null;
    try {
        event = await prisma.event.findUnique({ where: { id: eventId }, include: WITH_ENTRIES });
        isOver = event !== null && event.startsAt.getTime() <= Date.now();
        if (!event) {
            refusal = "Cet événement n'existe plus.";
        } else if (isOver) {
            refusal = "Cet événement a déjà commencé, il ne peut plus être modifié.";
        } else if (action === 'join') {
            refusal = await join(eventId, user.id);
        } else if (action === 'leave') {
            refusal = await leave(eventId, user.id);
        } else if (user.id !== event.creatorId && !memberPermissions.has(PermissionFlagsBits.ManageEvents)) {
            refusal = "Seuls l'organisateur et les membres qui peuvent gérer les événements du serveur peuvent l'annuler.";
        } else if (action === 'confirm') {
            // Its entries are deleted with it
            await prisma.event.delete({ where: { id: eventId } });
        }

        // The entries have just changed
        if (!refusal && (action === 'join' || action === 'leave')) {
            event = await prisma.event.findUnique({ where: { id: eventId }, include: WITH_ENTRIES });
            if (!event) refusal = "Cet événement n'existe plus.";
        }
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }

    if (isOver) {
        // The buttons are of no use anymore
        await interaction.update({ components: [] });
        await interaction.followUp({ content: refusal, flags: MessageFlags.Ephemeral });
    } else if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
    } else if (action === 'cancel') {
        await interaction.showModal(buildCancelModal(event));
    } else if (action === 'confirm') {
        writeLogs(`/event: ${user.username} cancelled "${event.title}" on ${interaction.guild.name} (${interaction.guildId})`);
        await publishCancellation(client, interaction, event);
    } else {
        await interaction.update(buildMessage(client, event));
    }
};
