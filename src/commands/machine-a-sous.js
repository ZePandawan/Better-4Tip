const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const currency = require("../config/currency");
const { MAX_BET, MIN_BET } = require("../games/slots/rules");
const { displaySpin, play, runSpin } = require("../services/slots");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('machine-a-sous')
    .setDescription(`Joue tes ${currency.plural} à la machine à sous et tente le jackpot du serveur`)
    .setContexts(InteractionContextType.Guild)
    .addIntegerOption(option => option
        .setName('mise')
        .setDescription(`Ta mise, de ${MIN_BET} à ${currency.format(MAX_BET)}`)
        .setMinValue(MIN_BET)
        .setMaxValue(MAX_BET)
        .setRequired(true));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

// `defer` tells Discord to wait for the machine. Returns false if the reels are already turning for this member
function spin(interaction, bet, messageId, defer) {
    const { guildId, channelId, user } = interaction;
    return runSpin(guildId, user.id, async () => {
        let result;
        try {
            result = await play({ guildId, userId: user.id, channelId, messageId, bet });
        } catch (error) {
            writeLogs(`ERROR /machine-a-sous: ${error.stack || error}`);
            await replyPrivately(interaction, "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.");
            return;
        }
        if (!result.spin) {
            await replyPrivately(interaction, `Tu n'as pas assez pour cette mise : ton solde est de **${currency.format(result.balance)}**. Récupère ton cadeau du jour avec \`/${currency.plural.toLowerCase()} quotidien\`.`);
            return;
        }
        await defer();
        await displaySpin(result, payload => interaction.editReply(payload));
    });
}

exports.run = async (client, interaction) => {
    const isAlone = await spin(interaction, interaction.options.getInteger('mise'), null, () => interaction.deferReply());
    if (!isAlone) await replyPrivately(interaction, 'Tes rouleaux tournent encore, réessaie dans quelques secondes.');
};

// Buttons under the machine
exports.runComponent = async (client, interaction) => {
    const [, , userId, bet] = interaction.customId.split(':');
    if (interaction.user.id !== userId) {
        await replyPrivately(interaction, "Ce n'est pas ta machine. Lance la tienne avec `/machine-a-sous`.");
        return;
    }
    const isAlone = await spin(interaction, Number(bet), interaction.message.id, () => interaction.deferUpdate());
    // Second click of a double click: the reels are already turning
    if (!isAlone) await interaction.deferUpdate();
};
