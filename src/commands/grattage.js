const { SlashCommandBuilder, InteractionContextType, MessageFlags, messageLink } = require("discord.js");
const currency = require("../config/currency");
const { BOXES, CARDS } = require("../games/scratch/rules");
const { buyCard, displayCard, findCard, refreshMessage, scratch } = require("../services/scratch");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('grattage')
    .setDescription('Achète un ticket à gratter et trouve trois symboles identiques')
    .setContexts(InteractionContextType.Guild)
    .addStringOption(option => option
        .setName('ticket')
        .setDescription('Le ticket à acheter')
        .setChoices(Object.entries(CARDS).map(([kind, { name, emoji, price, prizes }]) => ({
            name: `${emoji} ${name} · ${currency.format(price)}, jusqu'à ${currency.format(price * prizes[0].multiplier)} à gagner`,
            value: kind,
        })))
        .setRequired(true));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

async function replyDatabaseError(interaction, error) {
    writeLogs(`ERROR /grattage: ${error.stack || error}`);
    await replyPrivately(interaction, "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.");
}

// Buys the card, or finds the one in progress. Returns null once the member has been told why there is none
async function buy(interaction, kind, messageId) {
    const { guildId, channelId, user } = interaction;
    let result;
    try {
        result = await buyCard({ guildId, userId: user.id, channelId, messageId, kind });
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return null;
    }
    if (result.card) return result;
    await replyPrivately(interaction, `Tu n'as pas assez pour ce ticket : ton solde est de **${currency.format(result.balance)}**. Récupère ton cadeau du jour avec \`/${currency.plural.toLowerCase()} quotidien\`.`);
    return null;
}

async function tellResumed(interaction, { isResumed }) {
    if (!isResumed) return;
    await interaction.followUp({ content: "Tu avais déjà un ticket à finir : le voici. Aucun autre ticket n'a été acheté.", flags: MessageFlags.Ephemeral });
}

exports.run = async (client, interaction) => {
    const result = await buy(interaction, interaction.options.getString('ticket'), null);
    if (!result) return;
    await interaction.deferReply();
    await displayCard(result.card.id, payload => interaction.editReply(payload));
    await tellResumed(interaction, result);
};

// Buttons under a finished card: grattage:buy:<member>:<kind>
async function runBuy(interaction, userId, kind) {
    if (interaction.user.id !== userId) {
        await replyPrivately(interaction, "Ce n'est pas ton ticket. Achète le tien avec `/grattage`.");
        return;
    }
    const messageId = interaction.message.id;
    const result = await buy(interaction, kind, messageId);
    if (!result) return;
    await interaction.deferUpdate();
    await refreshMessage(messageId, result.card.id, payload => interaction.editReply(payload));
    await tellResumed(interaction, result);
}

// Buttons of a card: grattage:box:<card>:<box> and grattage:all:<card>
async function runScratch(interaction, id, boxes) {
    const { user, message } = interaction;
    let card;
    try {
        card = await findCard(id);
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }
    if (!card) {
        await replyPrivately(interaction, "Ce ticket n'est plus disponible. Achètes-en un avec `/grattage`.");
        return;
    }
    if (card.userId !== user.id) {
        await replyPrivately(interaction, "Ce n'est pas ton ticket. Achète le tien avec `/grattage`.");
        return;
    }
    if (card.messageId && card.messageId !== message.id) {
        await replyPrivately(interaction, `Ce ticket continue ici : ${messageLink(card.channelId, card.messageId, card.guildId)}`);
        return;
    }
    try {
        await scratch(id, boxes);
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }
    await interaction.deferUpdate();
    await refreshMessage(message.id, id, payload => interaction.editReply(payload));
}

exports.runComponent = async (client, interaction) => {
    const [, action, id, value] = interaction.customId.split(':');
    if (action === 'buy') await runBuy(interaction, id, value);
    else await runScratch(interaction, Number(id), action === 'all' ? [...Array(BOXES).keys()] : [Number(value)]);
};
