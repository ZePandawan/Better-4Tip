const { SlashCommandBuilder } = require("discord.js");

exports.data = new SlashCommandBuilder()
    .setName('test')
    .setDescription('Only test for dev');

exports.run = async (client, interaction) => {
    await interaction.reply("Pong");
};
