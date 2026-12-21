const { SlashCommandBuilder , Routes, PermissionFlagsBits  } = require("discord.js");
const { REST } = require("@discordjs/rest");
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

const commands = [
    new SlashCommandBuilder().setName('test')
        .setDescription('Only test for dev'),
]
    .map(command => command.toJSON());

const rest = new REST({ version: "10"}).setToken(token);

rest.put(Routes.applicationCommands(clientId), { body : commands})
    .then((data) => console.log(`Succesfully registered ${data.length} application commands. `))
    .catch(console.error);