const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, TimestampStyles, time } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

const UNITS = {
    minutes: 60 * 1000,
    heures: 60 * 60 * 1000,
    jours: 24 * 60 * 60 * 1000,
};
const MAX_DURATION = 28 * UNITS.jours; // Discord's limit
const MAX_AUDIT_REASON = 512; // Discord's limit for the audit log

exports.data = new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Exclut temporairement un membre du serveur')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(option => option
        .setName('membre')
        .setDescription('Le membre à exclure temporairement')
        .setRequired(true))
    .addIntegerOption(option => option
        .setName('duree')
        .setDescription("La durée de l'exclusion, dans l'unité choisie (28 jours maximum)")
        .setMinValue(1)
        .setMaxValue(MAX_DURATION / UNITS.minutes)
        .setRequired(true))
    .addStringOption(option => option
        .setName('unite')
        .setDescription("L'unité de la durée")
        .addChoices(Object.keys(UNITS).map(unit => ({ name: unit, value: unit })))
        .setRequired(true))
    .addStringOption(option => option
        .setName('raison')
        .setDescription("La raison de l'exclusion")
        .setMaxLength(1000) // An embed field holds 1024 characters
        .setRequired(true));

// Returns why the member can't be timed out, or null if they can
function getRefusal(interaction, user, member, duration) {
    if (!member) return "Cette personne n'est pas sur le serveur.";
    if (user.bot) return "Tu ne peux pas exclure un bot.";
    if (user.id === interaction.user.id) return "Tu ne peux pas t'exclure toi-même.";

    const { ownerId } = interaction.guild;
    if (user.id === ownerId) return "Tu ne peux pas exclure le propriétaire du serveur.";
    if (interaction.user.id !== ownerId && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
        return "Tu ne peux pas exclure un membre dont le rôle est égal ou supérieur au tien.";
    }

    if (duration > MAX_DURATION) return "La durée ne peut pas dépasser 28 jours.";

    // What Discord itself would refuse
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return "Discord ne permet pas d'exclure temporairement un administrateur.";
    if (!interaction.appPermissions.has(PermissionFlagsBits.ModerateMembers)) {
        return "Il me manque la permission « Exclure temporairement des membres ».";
    }
    if (!member.manageable) return "Mon rôle doit être placé au-dessus de celui de ce membre pour que je puisse l'exclure.";
    return null;
}

exports.run = async (client, interaction) => {
    const user = interaction.options.getUser('membre');
    const member = interaction.options.getMember('membre');
    const amount = interaction.options.getInteger('duree');
    const unit = interaction.options.getString('unite');
    const reason = interaction.options.getString('raison');
    const { guildId } = interaction;
    const duration = amount * UNITS[unit];

    const refusal = getRefusal(interaction, user, member, duration);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    const expiresAt = new Date(Date.now() + duration);
    try {
        await member.disableCommunicationUntil(expiresAt, `${interaction.user.username} : ${reason}`.slice(0, MAX_AUDIT_REASON));
    } catch (error) {
        writeLogs(`ERROR /timeout (Discord): ${error.stack || error}`);
        await interaction.reply({
            content: "Discord a refusé l'exclusion. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    // Recorded after Discord accepted, so the history only holds real timeouts
    let saved = true;
    try {
        await prisma.infraction.create({
            data: {
                userId: user.id,
                moderatorId: interaction.user.id,
                type: 'TIMEOUT',
                reason,
                expiresAt,
                // An infraction needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
        });
    } catch (error) {
        saved = false;
        writeLogs(`ERROR /timeout (database): ${error.stack || error}`);
    }

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Exclusion temporaire')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
            { name: 'Membre', value: `${user}`, inline: true },
            { name: 'Durée', value: `${amount} ${amount > 1 ? unit : unit.slice(0, -1)}`, inline: true },
            { name: 'Fin', value: time(expiresAt, TimestampStyles.RelativeTime), inline: true },
            { name: 'Raison', value: reason },
        )
        .setFooter({ text: `Exclu par ${interaction.user.username}` })
        .setTimestamp();

    // Mentions in an embed don't notify, so the member is also mentioned in the message
    await interaction.reply({ content: `${user}`, embeds: [embed] });

    if (!saved) {
        await interaction.followUp({
            content: "Le membre est bien exclu, mais la sanction n'a pas pu être enregistrée. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
    }
};
