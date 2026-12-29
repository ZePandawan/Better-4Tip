const { SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits, messageLink } = require("discord.js");
const currency = require("../config/currency");
const { buildNumbersModal, buildTableMessage } = require("../games/roulette/message");
const { MAX_PLAYERS, MAX_STAKE, MIN_BET, parseNumbers } = require("../games/roulette/rules");
const { clearBets, displayTable, getMember, moveTable, openTable, placeBets, readDisplay, repeatBets, setChip, setReady, startNextRound } = require("../services/roulette");
const getMissingPermission = require("../utils/getMissingPermission");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('roulette')
    .setDescription(`Ouvre une table de roulette où tout le salon peut miser ses ${currency.plural}`)
    .setContexts(InteractionContextType.Guild);

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

const REFUSALS = {
    closed: () => 'Les jeux sont faits pour ce tour, attends le prochain.',
    full: () => `La table est complète : ${MAX_PLAYERS} joueurs au maximum par tour.`,
    limit: ({ stake }) => `Tu peux miser ${currency.format(MAX_STAKE)} au maximum par tour, et tu as déjà misé **${currency.format(stake)}**.`,
    poor: ({ balance }) => `Tu n'as pas assez pour cette mise : ton solde est de **${currency.format(balance)}**. Récupère ton cadeau du jour avec \`/${currency.plural.toLowerCase()} quotidien\`.`,
    noBets: () => "Tu n'as pas encore misé sur ce tour.",
    alreadyPlaced: () => 'Tu as déjà misé sur ce tour. Retire tes mises avant de reprendre les précédentes.',
    nothingToRepeat: () => "Tu n'as pas encore de mises à reprendre à cette table.",
};

async function replyDatabaseError(interaction, error) {
    writeLogs(`ERROR /roulette: ${error.stack || error}`);
    await replyPrivately(interaction, "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.");
}

exports.run = async (client, interaction) => {
    const { guildId, channelId, appPermissions } = interaction;

    // The bot edits the table by itself when the wheel spins, long after the command
    const missing = getMissingPermission(interaction)
        ?? (appPermissions.has(PermissionFlagsBits.AttachFiles) ? null : 'Il me manque la permission « Joindre des fichiers » dans ce salon.');
    if (missing) {
        await replyPrivately(interaction, missing);
        return;
    }

    let table;
    try {
        const { id } = await openTable(guildId, channelId);
        table = await readDisplay(id);
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }
    if (table.result !== null) {
        await replyPrivately(interaction, 'La roue tourne déjà dans ce salon, réessaie dans quelques secondes.');
        return;
    }

    // A table already open moves down to the new message
    await interaction.deferReply();
    const message = await interaction.editReply(await buildTableMessage(table));
    const previousId = await moveTable(table.id, message.id);
    if (previousId) await interaction.channel?.messages.delete(previousId).catch(() => {}); // May already be deleted
    // Someone may have bet meanwhile
    await displayTable(client, table.id);
};

// Buttons, menu and form of the table
exports.runComponent = async (client, interaction) => {
    const [, action, tableId, tableRound, key] = interaction.customId.split(':');
    const [id, round] = [Number(tableId), Number(tableRound)];
    const { guildId, user, message } = interaction;

    let result;
    try {
        const table = await readDisplay(id);
        if (!table) {
            await replyPrivately(interaction, "Cette table n'est plus disponible. Ouvres-en une avec `/roulette`.");
            return;
        }
        if (table.messageId !== message.id) {
            await replyPrivately(interaction, `Cette table a changé de place : ${messageLink(table.channelId, table.messageId, guildId)}`);
            return;
        }

        if (action === 'chip') {
            const chip = Number(interaction.values[0]);
            await setChip(id, user.id, chip);
            await replyPrivately(interaction, `Ton jeton vaut maintenant **${currency.format(chip)}** à cette table.`);
            return;
        }
        if (action === 'numbers' && !interaction.isModalSubmit()) {
            await interaction.showModal(buildNumbersModal(table, getMember(table, user.id).chip));
            return;
        }

        if (action === 'numbers') {
            const { keys, invalid } = parseNumbers(interaction.fields.getTextInputValue('numbers'));
            const amount = Number(interaction.fields.getTextInputValue('amount').replace(/\s/g, ''));
            if (invalid.length > 0 || keys.length === 0) {
                await replyPrivately(interaction, `Je n'ai pas reconnu cette mise : ${invalid.map(part => `\`${part.replaceAll('`', '')}\``).join(', ') || 'aucun numéro'}. Sépare les mises par des virgules, et les numéros voisins d'une même mise par un tiret : \`17, 17-20\`.`);
                return;
            }
            if (!Number.isInteger(amount) || amount < MIN_BET || amount > MAX_STAKE) {
                await replyPrivately(interaction, `Chaque mise doit être un nombre entier, de ${MIN_BET} à ${currency.format(MAX_STAKE)}.`);
                return;
            }
            result = await placeBets(id, round, user.id, keys, amount);
        } else if (action === 'bet') {
            result = await placeBets(id, round, user.id, [key]);
        } else if (action === 'repeat') {
            result = await repeatBets(id, user.id);
        } else if (action === 'clear') {
            result = await clearBets(id, round, user.id);
        } else if (action === 'ready') {
            result = await setReady(id, round, user.id);
        } else {
            result = await startNextRound(id, round);
        }
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }

    if (result?.refusal) {
        await replyPrivately(interaction, REFUSALS[result.refusal](result));
        return;
    }
    await interaction.deferUpdate();
    await displayTable(client, id);
};
