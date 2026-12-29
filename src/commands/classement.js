const { SlashCommandBuilder, EmbedBuilder, InteractionContextType } = require("discord.js");
const { getLevel, listXp } = require("../services/xp");
const { describeRanking } = require("../utils/rankMembers");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('classement')
    .setDescription("Affiche les membres du serveur qui ont le plus d'XP")
    .setContexts(InteractionContextType.Guild);

exports.run = async (client, interaction) => {
    const { guild, guildId, user } = interaction;
    await interaction.deferReply();
    try {
        const ranking = await describeRanking(guild, await listXp(guildId), user.id,
            ({ xp }) => `**Niveau ${getLevel(xp).level}** (${xp.toLocaleString('fr-FR')} XP)`);
        const embed = new EmbedBuilder()
            .setColor("#e8b64c")
            .setAuthor({ name: guild.name, iconURL: guild.iconURL() ?? undefined })
            .setTitle("🏆 Classement d'XP")
            .setDescription(ranking || "Personne n'a encore d'XP. Écris un message ou rejoins un salon vocal pour commencer.");
        await interaction.editReply({ embeds: [embed] });
    } catch (error) {
        writeLogs(`ERROR /classement: ${error.stack || error}`);
        await interaction.editReply({ content: 'Une erreur est survenue. Le détail est dans les logs du bot.' });
    }
};
