const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Avertit un membre du serveur')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(option => option
        .setName('membre')
        .setDescription('Le membre à avertir')
        .setRequired(true))
    .addStringOption(option => option
        .setName('raison')
        .setDescription("La raison de l'avertissement")
        .setMaxLength(1000) // An embed field holds 1024 characters
        .setRequired(true));

// Returns why the member can't be warned, or null if they can
function getRefusal(interaction, user, member) {
    if (!member) return "Cette personne n'est pas sur le serveur.";
    if (user.bot) return "Tu ne peux pas avertir un bot.";
    if (user.id === interaction.user.id) return "Tu ne peux pas t'avertir toi-même.";

    const { ownerId } = interaction.guild;
    if (user.id === ownerId) return "Tu ne peux pas avertir le propriétaire du serveur.";
    if (interaction.user.id !== ownerId && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
        return "Tu ne peux pas avertir un membre dont le rôle est égal ou supérieur au tien.";
    }
    return null;
}

exports.run = async (client, interaction) => {
    const user = interaction.options.getUser('membre');
    const member = interaction.options.getMember('membre');
    const reason = interaction.options.getString('raison');
    const { guildId } = interaction;

    const refusal = getRefusal(interaction, user, member);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    let warnCount;
    try {
        await prisma.infraction.create({
            data: {
                userId: user.id,
                moderatorId: interaction.user.id,
                type: 'WARN',
                reason,
                // An infraction needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
        });
        warnCount = await prisma.infraction.count({ where: { guildId, userId: user.id, type: 'WARN' } });
    } catch (error) {
        writeLogs(`ERROR /warn: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Avertissement')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
            { name: 'Membre', value: `${user}`, inline: true },
            { name: 'Total', value: `${warnCount} avertissement${warnCount > 1 ? 's' : ''}`, inline: true },
            { name: 'Raison', value: reason },
        )
        .setFooter({ text: `Averti par ${interaction.user.username}` })
        .setTimestamp();

    // Mentions in an embed don't notify, so the member is also mentioned in the message
    await interaction.reply({ content: `${user}`, embeds: [embed] });
};
