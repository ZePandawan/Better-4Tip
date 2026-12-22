const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, TimestampStyles, time } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

const TYPES = {
    WARN: 'Avertissement',
    TIMEOUT: 'Exclusion temporaire',
    KICK: 'Expulsion',
    BAN: 'Bannissement',
};
const MAX_PER_PAGE = 5;
const MAX_PAGE_LENGTH = 4096; // Discord's limit for an embed description
const BUTTONS_LIFETIME = 10 * 60 * 1000; // Discord allows editing the reply for 15 minutes

exports.data = new SlashCommandBuilder()
    .setName('infractions')
    .setDescription("Affiche l'historique des sanctions d'un membre")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(option => option
        .setName('membre')
        .setDescription("Le membre à consulter (ou l'ID d'une personne qui n'est plus sur le serveur)")
        .setRequired(true));

function formatInfraction({ type, reason, moderatorId, createdAt, expiresAt }) {
    const lines = [
        `**${TYPES[type] ?? type}** · ${time(createdAt, TimestampStyles.ShortDateTime)}`,
        `Par <@${moderatorId}>`,
    ];
    if (expiresAt) lines.push(`Fin prévue : ${time(expiresAt, TimestampStyles.ShortDateTime)}`);
    lines.push(`Raison : ${reason ?? 'Non précisée'}`);
    return lines.join('\n');
}

// Reasons can be long, so a page also ends when the next infraction would not fit
function buildPages(infractions) {
    const pages = [];
    let entries = [];
    for (const entry of infractions.map(formatInfraction)) {
        if (entries.length === MAX_PER_PAGE || [...entries, entry].join('\n\n').length > MAX_PAGE_LENGTH) {
            pages.push(entries.join('\n\n'));
            entries = [];
        }
        entries.push(entry);
    }
    pages.push(entries.join('\n\n'));
    return pages;
}

exports.run = async (client, interaction) => {
    // Only the user is needed: someone kicked or banned is no longer a member
    const user = interaction.options.getUser('membre');
    const { guildId } = interaction;

    let infractions;
    try {
        infractions = await prisma.infraction.findMany({
            where: { guildId, userId: user.id },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
    } catch (error) {
        writeLogs(`ERROR /infractions: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (infractions.length === 0) {
        await interaction.reply({
            content: `${user} (\`${user.username}\`) n'a aucune sanction enregistrée sur ce serveur.`,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const pages = buildPages(infractions);
    const total = `${infractions.length} sanction${infractions.length > 1 ? 's' : ''}`;
    let page = 0;

    const buildMessage = () => {
        const embed = new EmbedBuilder()
            .setColor("#0022a8")
            .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
            .setTitle(`Sanctions de ${user.username}`)
            .setThumbnail(user.displayAvatarURL())
            .setDescription(pages[page])
            .setFooter({ text: pages.length > 1 ? `${total} · Page ${page + 1}/${pages.length}` : total });
        if (pages.length === 1) return { embeds: [embed] };

        const buttons = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('previous')
                .setLabel('Précédent')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(page === 0),
            new ButtonBuilder()
                .setCustomId('next')
                .setLabel('Suivant')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(page === pages.length - 1),
        );
        return { embeds: [embed], components: [buttons] };
    };

    const response = await interaction.reply({ ...buildMessage(), withResponse: true });
    if (pages.length === 1) return;

    // Only the moderator sees the reply, so nobody else can press its buttons
    const collector = response.resource.message.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: BUTTONS_LIFETIME,
    });

    // These run after the command has ended, so an error not caught here would stop the bot
    collector.on('collect', async button => {
        // A quick double click can arrive before the button is disabled
        page = Math.min(Math.max(page + (button.customId === 'next' ? 1 : -1), 0), pages.length - 1);
        try {
            await button.update(buildMessage());
        } catch (error) {
            writeLogs(`ERROR /infractions (page): ${error.stack || error}`);
        }
    });
    collector.on('end', async () => {
        try {
            await interaction.editReply({ components: [] });
        } catch (error) {
            writeLogs(`WARNING /infractions (buttons): ${error.stack || error}`);
        }
    });
};
