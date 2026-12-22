const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require("discord.js");

exports.data = new SlashCommandBuilder()
    .setName('help')
    .setDescription('Affiche la liste des commandes disponibles');

exports.run = async (client, interaction) => {
    // Built on each call from the commands the bot has actually loaded
    const lines = client.commands
        .map(command => command.data)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, description }) => `**/${name}** : ${description}`);

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Commandes disponibles')
        .setDescription(lines.join('\n'))
        .setFooter({ text: `Demandé par ${interaction.user.username}` })
        .setTimestamp();


    await interaction.reply({ embeds: [embed] });
};
