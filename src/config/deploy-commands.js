const fs = require("node:fs");
const path = require("node:path");
const { Routes } = require("discord.js");
const { REST } = require("@discordjs/rest");
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

// Each command describes itself through its exported `data`
const commandsDir = path.resolve(__dirname, '../commands');
const commands = fs.readdirSync(commandsDir)
    .filter(file => file.endsWith('.js'))
    .map(file => require(path.join(commandsDir, file)).data.toJSON());

const rest = new REST({ version: "10"}).setToken(token);

rest.put(Routes.applicationCommands(clientId), { body : commands})
    .then((data) => console.log(`Succesfully registered ${data.length} application commands. `))
    .catch(console.error);