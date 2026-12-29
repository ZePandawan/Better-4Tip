const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const currency = require("../config/currency");
const { MAX_BET, MAX_SIDE_BET, MIN_BET, SIDE_BETS } = require("../games/blackjack/rules");
const prisma = require("../services/database");
const { displayGame, playMove, runAlone, startGame } = require("../services/blackjack");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('blackjack')
    .setDescription(`Joue tes ${currency.plural} au blackjack contre le croupier`)
    .setContexts(InteractionContextType.Guild)
    .addIntegerOption(option => option
        .setName('mise')
        .setDescription(`Ta mise, de ${MIN_BET} à ${currency.format(MAX_BET)}`)
        .setMinValue(MIN_BET)
        .setMaxValue(MAX_BET)
        .setRequired(true))
    .addIntegerOption(option => option
        .setName('paire')
        .setDescription(`Side bet : tes deux premières cartes font une paire (jusqu'à X${SIDE_BETS.pair.odds.perfect})`)
        .setMinValue(MIN_BET)
        .setMaxValue(MAX_SIDE_BET))
    .addIntegerOption(option => option
        .setName('21-plus-3')
        .setDescription(`Side bet : une combinaison de poker avec la carte du croupier (jusqu'à X${SIDE_BETS.trio.odds.suitedTrips})`)
        .setMinValue(MIN_BET)
        .setMaxValue(MAX_SIDE_BET));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

const getPoorMessage = balance => `Tu n'as pas assez pour miser autant : ton solde est de **${currency.format(balance)}**. Récupère ton cadeau du jour avec \`/${currency.plural.toLowerCase()} quotidien\`.`;

// The side bets of the last game, to place them again
function getLastSideBets({ state }) {
    const { sideBets = {} } = JSON.parse(state);
    return Object.fromEntries(Object.entries(sideBets).map(([key, { bet }]) => [key, bet]));
}

async function replyDatabaseError(interaction, error) {
    writeLogs(`ERROR /blackjack: ${error.stack || error}`);
    await replyPrivately(interaction, "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.");
}

exports.run = async (client, interaction) => {
    const { guildId, channelId, user, options } = interaction;

    const isAlone = await runAlone(guildId, user.id, async () => {
        let result;
        try {
            result = await startGame({
                guildId,
                userId: user.id,
                channelId,
                bet: options.getInteger('mise'),
                sideBets: { pair: options.getInteger('paire') ?? 0, trio: options.getInteger('21-plus-3') ?? 0 },
            });
        } catch (error) {
            await replyDatabaseError(interaction, error);
            return;
        }
        if (!result.game) {
            await replyPrivately(interaction, getPoorMessage(result.balance));
            return;
        }

        await interaction.deferReply();
        await displayGame(result, payload => interaction.editReply(payload), { isRevealed: true });
        if (result.isResumed) {
            await interaction.followUp({ content: "Tu avais déjà une partie en cours : la voici. Ta nouvelle mise n'a pas été prise.", flags: MessageFlags.Ephemeral });
        }
    });
    if (!isAlone) await replyPrivately(interaction, 'Ta partie est encore en train de se jouer, réessaie dans quelques secondes.');
};

// Buttons of the table
exports.runComponent = async (client, interaction) => {
    const [, action, id, version] = interaction.customId.split(':');
    const { guildId, channelId, user, message } = interaction;

    let game;
    try {
        game = await prisma.blackjackGame.findUnique({ where: { id: Number(id) } });
    } catch (error) {
        await replyDatabaseError(interaction, error);
        return;
    }
    if (!game) {
        await replyPrivately(interaction, "Cette partie n'est plus disponible. Lances-en une avec `/blackjack`.");
        return;
    }
    if (game.userId !== user.id) {
        await replyPrivately(interaction, "Ce n'est pas ta partie. Lance la tienne avec `/blackjack`.");
        return;
    }

    const isAlone = await runAlone(guildId, user.id, async () => {
        let result;
        try {
            result = action === 'replay'
                ? await startGame({ guildId, userId: user.id, channelId, messageId: message.id, bet: game.bet, sideBets: getLastSideBets(game) })
                : await playMove(game.id, Number(version), action);
        } catch (error) {
            await replyDatabaseError(interaction, error);
            return;
        }
        if (!result.game) {
            await replyPrivately(interaction, action === 'replay' ? getPoorMessage(result.balance) : "Cette partie n'est plus disponible.");
            return;
        }

        await interaction.deferUpdate();
        // An outdated button only refreshes the table
        const isRevealed = result.isPlayed ?? !result.isResumed;
        await displayGame(result, payload => interaction.editReply(payload), { isRevealed });
    });
    // Second click of a double click: the first one is already being played
    if (!isAlone) await interaction.deferUpdate();
};
