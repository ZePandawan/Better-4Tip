const {Client, Events, GatewayIntentBits, Collection} = require("discord.js");
const token = process.env.DISCORD_TOKEN;
const fs = require("node:fs");
const writeLogs = require("./utils/writeLogs")
const startReminders = require("./services/reminders");
const startEvents = require("./services/events");
const { startBank } = require("./services/bank");
const { startBlackjack } = require("./services/blackjack");
const { startRoulette } = require("./services/roulette");
const { startSlots } = require("./services/slots");
const { startScratch } = require("./services/scratch");
const { startXp } = require("./services/xp");
// The messages and the voice states are only used to count the XP
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildVoiceStates]});

// --------------------------------------------------------------------
// Initialize bot's commands
// --------------------------------------------------------------------
client.commands = new Collection();
const commandFiles = fs.readdirSync('./src/commands').filter(file => file.endsWith('.js'));
commandFiles.forEach(commandFile => {
    let commandConfig = require(`./commands/${commandFile}`);
    client.commands.set(commandConfig.data.name, commandConfig);
})
// --------------------------------------------------------------------

// --------------------------------------------------------------------
// Once Ready Log
// --------------------------------------------------------------------
client.once(Events.ClientReady, (readyClient) => {
    console.log(`Bot logged in as ${readyClient.user.tag} at ${new Date().toLocaleTimeString()}`);
    writeLogs(`Bot logged in as ${readyClient.user.tag}`);
    startReminders(readyClient);
    startEvents(readyClient);
    startBank(readyClient);
    startBlackjack(readyClient);
    startRoulette(readyClient);
    startSlots(readyClient);
    startScratch(readyClient);
    startXp(readyClient);
});
// --------------------------------------------------------------------

// --------------------------------------------------------------------
// Log a message if we have a shutdown
// --------------------------------------------------------------------
function handleShutdown(signal) {
  writeLogs(`Bot shutting down (Signal: ${signal})`);
  client.destroy(); // Cleanly disconnects the bot from Discord
  process.exit(0);  // Exits the Node.js process
}

process.on('SIGINT', () => handleShutdown('SIGINT / Ctrl+C'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
  writeLogs(`CRITICAL ERROR: ${error.stack || error}`);
  client.destroy();
  process.exit(1);
});
// --------------------------------------------------------------------

// --------------------------------------------------------------------
// Run the command if command exists on client.commands
// --------------------------------------------------------------------
client.on('interactionCreate', async interaction => {
    // Buttons and forms whose ID starts with a command name, such as "event:join:12", go to that command
    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
        const command = client.commands.get(interaction.customId.split(':')[0]);
        command?.runComponent?.(client, interaction).catch(console.error);
        return;
    }

    if (!interaction.isChatInputCommand()) return;
    const { commandName } = interaction;


    if(client.commands.has(commandName)){
        client.commands.get(commandName).run(client, interaction).catch(console.error);
    }
});
// --------------------------------------------------------------------

client.login(token); 
