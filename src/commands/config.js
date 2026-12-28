const { ChannelType, SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, channelMention, roleMention } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

// Each setting is a column of the Guild table, named after its option in /config modifier
const SETTINGS = [
    { option: 'salon_logs', column: 'logChannelId', label: 'Salon des logs' },
    { option: 'salon_bienvenue', column: 'welcomeChannelId', label: 'Salon de bienvenue' },
    { option: 'salon_evenements', column: 'eventChannelId', label: 'Salon des événements' },
    { option: 'categorie_tickets', column: 'ticketCategoryId', label: 'Catégorie des tickets' },
    { option: 'role_staff', column: 'staffRoleId', label: 'Rôle du staff' },
];

exports.data = new SlashCommandBuilder()
    .setName('config')
    .setDescription('Affiche ou modifie les réglages du serveur')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(subcommand => subcommand
        .setName('afficher')
        .setDescription('Affiche les réglages actuels'))
    .addSubcommand(subcommand => subcommand
        .setName('modifier')
        .setDescription('Modifie un ou plusieurs réglages')
        .addChannelOption(option => option
            .setName('salon_logs')
            .setDescription('Le salon où écrire les logs du bot')
            .addChannelTypes(ChannelType.GuildText))
        .addChannelOption(option => option
            .setName('salon_bienvenue')
            .setDescription('Le salon où accueillir les nouveaux membres')
            .addChannelTypes(ChannelType.GuildText))
        .addChannelOption(option => option
            .setName('salon_evenements')
            .setDescription('Le salon où mentionner les inscrits quand un événement commence')
            .addChannelTypes(ChannelType.GuildText))
        .addChannelOption(option => option
            .setName('categorie_tickets')
            .setDescription('La catégorie où créer les tickets')
            .addChannelTypes(ChannelType.GuildCategory))
        .addRoleOption(option => option
            .setName('role_staff')
            .setDescription('Le rôle des membres du staff')))
    .addSubcommand(subcommand => subcommand
        .setName('vider')
        .setDescription('Vide un réglage')
        .addStringOption(option => option
            .setName('reglage')
            .setDescription('Le réglage à vider')
            .addChoices(SETTINGS.map(({ label, column }) => ({ name: label, value: column })))
            .setRequired(true)));

// Returns why these settings can't be saved, or null if they can
function getRefusal({ guild, options }) {
    if (SETTINGS.every(({ option }) => !options.get(option))) return "Choisis au moins un réglage à modifier.";

    for (const option of ['salon_logs', 'salon_bienvenue', 'salon_evenements']) {
        const channel = options.getChannel(option);
        if (!channel) continue;
        const permissions = guild.members.me.permissionsIn(channel.id);
        if (!permissions.has(PermissionFlagsBits.ViewChannel)) return `Il me manque la permission « Voir le salon » dans ${channel}.`;
        if (!permissions.has(PermissionFlagsBits.SendMessages)) return `Il me manque la permission « Envoyer des messages » dans ${channel}.`;
        if (!permissions.has(PermissionFlagsBits.EmbedLinks)) return `Il me manque la permission « Intégrer des liens » dans ${channel}.`;
    }

    const role = options.getRole('role_staff');
    if (role?.id === guild.id) return "Le rôle du staff ne peut pas être @everyone.";
    if (role?.managed) return "Le rôle du staff ne peut pas être un rôle géré par Discord ou par une application.";
    return null;
}

function formatSetting(guild, column, id) {
    if (!id) return 'Non défini';
    // The channel or the role may have been deleted since it was saved
    if (column === 'staffRoleId') return guild.roles.cache.has(id) ? roleMention(id) : 'Rôle supprimé';
    return guild.channels.cache.has(id) ? channelMention(id) : 'Salon supprimé';
}

exports.run = async (client, interaction) => {
    const { guild, guildId, options } = interaction;
    const subcommand = options.getSubcommand();

    // Columns to write, empty when the settings are only displayed
    const changes = {};
    if (subcommand === 'modifier') {
        const refusal = getRefusal(interaction);
        if (refusal) {
            await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
            return;
        }
        for (const { option, column } of SETTINGS) {
            const selected = options.get(option);
            if (selected) changes[column] = selected.value; // The ID of the channel or role
        }
    } else if (subcommand === 'vider') {
        changes[options.getString('reglage')] = null;
    }
    const changed = Object.keys(changes).length > 0;

    let settings;
    try {
        settings = changed
            ? await prisma.guild.upsert({ where: { id: guildId }, create: { id: guildId, ...changes }, update: changes })
            : await prisma.guild.findUnique({ where: { id: guildId } });
    } catch (error) {
        writeLogs(`ERROR /config: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (changed) writeLogs(`/config: ${interaction.user.username} changed ${JSON.stringify(changes)} on ${guild.name} (${guildId})`);

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle(changed ? 'Réglages mis à jour' : 'Réglages du serveur')
        // No row yet means that nothing has been set on this server
        .addFields(SETTINGS.map(({ column, label }) => ({ name: label, value: formatSetting(guild, column, settings?.[column]) })))
        .setTimestamp();

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
};
