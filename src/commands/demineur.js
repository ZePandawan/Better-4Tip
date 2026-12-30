const { LabelBuilder, ModalBuilder, SlashCommandBuilder, InteractionContextType, MessageFlags, TextInputBuilder, TextInputStyle, messageLink } = require("discord.js");
const currency = require("../config/currency");
const { LEVELS, parseMoves } = require("../games/minesweeper/rules");
const { abandon, changeView, displayGame, findGame, playMoves, refreshGame, startGame } = require("../services/minesweeper");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('demineur')
    .setDescription(`Trouve toutes les mines d'une grille et gagne des ${currency.plural}`)
    .setContexts(InteractionContextType.Guild)
    .addStringOption(option => option
        .setName('niveau')
        .setDescription('La difficulté de la grille')
        .setChoices(Object.entries(LEVELS).map(([level, { name, emoji, columns, rows, mineCount, reward }]) => ({
            name: `${emoji} ${name} · ${columns} x ${rows}, ${mineCount} mines, ${currency.format(reward)} à gagner`,
            value: level,
        })))
        .setRequired(true));

const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

// Runs the task, and returns false once the member has been told that the database failed
async function tryDatabase(interaction, task) {
    try {
        await task();
        return true;
    } catch (error) {
        writeLogs(`ERROR /demineur: ${error.stack || error}`);
        await replyPrivately(interaction, "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.");
        return false;
    }
}

async function start(interaction, level, messageId, display) {
    const { guildId, channelId, user } = interaction;
    let result;
    if (!await tryDatabase(interaction, async () => { result = await startGame({ guildId, userId: user.id, channelId, messageId, level }); })) return;
    await display(result.game.id);
    if (result.isResumed) {
        await interaction.followUp({ content: "Tu avais déjà une grille en cours : la voici. Termine-la ou abandonne-la pour en commencer une autre.", flags: MessageFlags.Ephemeral });
    }
}

exports.run = (client, interaction) => start(interaction, interaction.options.getString('niveau'), null, async id => {
    await interaction.deferReply();
    await displayGame(id, payload => interaction.editReply(payload));
});

// Buttons under a finished game: demineur:new:<member>:<level>
async function runNew(interaction, userId, level) {
    if (interaction.user.id !== userId) {
        await replyPrivately(interaction, "Ce n'est pas ta grille. Lance la tienne avec `/demineur`.");
        return;
    }
    const messageId = interaction.message.id;
    await start(interaction, level, messageId, async id => {
        await interaction.deferUpdate();
        await refreshGame(messageId, id, payload => interaction.editReply(payload));
    });
}

const buildMovesModal = ({ id }) => new ModalBuilder()
    .setCustomId(`demineur:moves:${id}`)
    .setTitle('Écrire des coups')
    .addLabelComponents(new LabelBuilder()
        .setLabel('Tes coups, séparés par des espaces')
        .setDescription('B4 creuse la case B4, et !B4 y pose ou retire un drapeau. Ils sont joués dans cet ordre.')
        .setTextInputComponent(new TextInputBuilder()
            .setCustomId('moves')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('B4 C7 !D5')
            .setMaxLength(200)));

// What each button changes in the game. `quit` only asks for a confirmation, which any other click removes
const ACTIONS = {
    zone: ({ id }, interaction) => changeView(id, { zone: Number(interaction.values[0]) }),
    mode: ({ id }, interaction, value) => changeView(id, { isFlagging: value === 'flag' }),
    quit: () => {},
    abandon: ({ id }) => abandon(id),
};
for (const action of ['open', 'chord', 'flag', 'unflag']) {
    ACTIONS[action] = ({ id }, interaction, value) => playMoves(id, [{ action, cell: Number(value) }]);
}

// Everything on a game in progress: demineur:<action>:<game>, sometimes with a value
exports.runComponent = async (client, interaction) => {
    const [, action, id, value] = interaction.customId.split(':');
    if (action === 'new') {
        await runNew(interaction, id, value);
        return;
    }

    const { user, message } = interaction;
    let game;
    if (!await tryDatabase(interaction, async () => { game = await findGame(Number(id)); })) return;
    if (!game) {
        await replyPrivately(interaction, "Cette grille n'est plus disponible. Lances-en une avec `/demineur`.");
        return;
    }
    if (game.userId !== user.id) {
        await replyPrivately(interaction, "Ce n'est pas ta grille. Lance la tienne avec `/demineur`.");
        return;
    }
    if (game.messageId && game.messageId !== message.id) {
        await replyPrivately(interaction, `Cette grille continue ici : ${messageLink(game.channelId, game.messageId, game.guildId)}`);
        return;
    }
    if (action === 'write') {
        await interaction.showModal(buildMovesModal(game));
        return;
    }

    let run = () => ACTIONS[action](game, interaction, value);
    if (action === 'moves') {
        const { moves, invalid } = parseMoves(JSON.parse(game.grid), interaction.fields.getTextInputValue('moves'));
        if (invalid.length > 0 || moves.length === 0) {
            await replyPrivately(interaction, "Rien n'a été joué, car je n'ai pas compris tes coups. Écris des cases de la grille, par exemple `B4 C2 !D5`.");
            return;
        }
        run = () => playMoves(game.id, moves);
    }
    if (!await tryDatabase(interaction, run)) return;
    await interaction.deferUpdate();
    await refreshGame(message.id, game.id, payload => interaction.editReply(payload), { isQuitting: action === 'quit' });
};
