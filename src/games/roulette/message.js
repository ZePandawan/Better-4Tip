const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, LabelBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextDisplayBuilder, TextInputBuilder, TextInputStyle, TimestampStyles, time } = require("discord.js");
const currency = require("../../config/currency");
const { describeUnlocked } = require("../../services/achievements");
const { BETS, CHIPS, MAX_STAKE, MIN_BET, describeResult, getColor, getPayout, getStake, isWinning } = require("./rules");
const { SEATS, drawTable } = require("./table");

const COLORS = { open: 0xe8b64c, red: 0xc4162a, black: 0x14161f, green: 0x0d8a4f };
const MAX_LISTED_BETS = 8;

// The outside bets, as they are on the buttons
const BUTTON_ROWS = [
    [['red', 'Rouge', ButtonStyle.Danger], ['black', 'Noir'], ['even', 'Pair'], ['odd', 'Impair']],
    [['low', '1-18'], ['high', '19-36'], ['dozen1', '1re douzaine'], ['dozen2', '2e douzaine'], ['dozen3', '3e douzaine']],
    [['column1', '1re colonne'], ['column2', '2e colonne'], ['column3', '3e colonne']],
];

function listBets(bets, result) {
    const entries = Object.entries(bets);
    const listed = entries.slice(0, MAX_LISTED_BETS).map(([key, amount]) => {
        const text = `${BETS.get(key).label} (${amount.toLocaleString('fr-FR')})`;
        return result !== null && isWinning(key, result) ? `**${text}**` : text;
    });
    const hidden = entries.length - listed.length;
    return listed.join(', ') + (hidden > 0 ? ` et ${hidden} autre${hidden > 1 ? 's' : ''}` : '');
}

function describePlayer({ userId, seat, bets, isReady, balance, unlocked }, result) {
    const stake = getStake(bets);
    const name = `${SEATS[seat].emoji} <@${userId}>`;
    if (result === null) return `${name} · **${currency.format(stake)}**${isReady ? ' · prêt ✅' : ''}\n-# ${listBets(bets, null)}`;
    const profit = getPayout(bets, result) - stake;
    const outcome = profit === 0 ? 'mise récupérée' : `${profit > 0 ? '+' : '-'}${currency.format(Math.abs(profit))}`;
    return [`${name} · **${outcome}** · solde ${currency.format(balance)}`, `-# ${listBets(bets, result)}`, describeUnlocked(unlocked)].filter(Boolean).join('\n');
}

const button = (customId, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (...components) => new ActionRowBuilder().addComponents(components);

// The table and its round are in the buttons, so they still work after a restart of the bot
function buildBettingRows({ id, round, players }) {
    const [evens, ...others] = BUTTON_ROWS.map(bets => bets.map(([key, label, style]) => button(`roulette:bet:${id}:${round}:${key}`, label, style)));
    return [
        row(new StringSelectMenuBuilder()
            .setCustomId(`roulette:chip:${id}:${round}`)
            .setPlaceholder('Choisir la valeur de ton jeton')
            .addOptions(CHIPS.map(chip => ({ label: `Jeton de ${currency.format(chip)}`, value: String(chip) })))),
        row(...evens, button(`roulette:numbers:${id}:${round}`, 'Numéros...', ButtonStyle.Primary)),
        ...others.map(buttons => row(...buttons)),
        row(
            button(`roulette:ready:${id}:${round}`, 'Lancer la roue', ButtonStyle.Success).setDisabled(players.length === 0),
            button(`roulette:repeat:${id}:${round}`, 'Reprendre mes mises'),
            button(`roulette:clear:${id}:${round}`, 'Retirer mes mises').setDisabled(players.length === 0),
        ),
    ];
}

function buildMessage({ image, name, description, title, color, lines, rows = [] }) {
    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://${name}`)
            .setDescription(description)))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent([`## ${title}`, ...lines].join('\n')));
    if (rows.length > 0) container.addActionRowComponents(rows);
    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: [new AttachmentBuilder(image, { name })],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

// With `isClosing`, the number is already drawn but stays secret
async function buildTableMessage(table, { isClosing = false } = {}) {
    const { id, round, players, spinAt } = table;
    const result = isClosing ? null : table.result;
    const history = isClosing ? table.history.slice(1) : table.history;
    const image = await drawTable({ players, history, result });
    const lines = players.map(player => describePlayer(player, result));
    const message = {
        image,
        name: `roulette-${id}-${round}-${Date.now()}.webp`,
        description: result === null ? 'Table de roulette avec les jetons posés' : `Table de roulette, numéro gagnant : ${describeResult(result)}`,
        lines,
    };
    if (isClosing) return buildMessage({ ...message, title: 'Rien ne va plus !', color: COLORS.open });
    if (result !== null) {
        return buildMessage({
            ...message,
            title: describeResult(result),
            color: COLORS[getColor(result)],
            rows: [row(
                button(`roulette:repeat:${id}:${round}`, 'Rejouer mes mises', ButtonStyle.Primary),
                button(`roulette:next:${id}:${round}`, 'Nouvelles mises'),
            )],
        });
    }

    if (spinAt) lines.unshift(`La roue part ${time(spinAt, TimestampStyles.RelativeTime)}, ou dès que tous les joueurs ont cliqué sur « Lancer la roue ».`);
    else lines.push(`Choisis ton jeton, puis clique sur tes mises : un clic pose un jeton. De ${MIN_BET} à ${currency.format(MAX_STAKE)} par tour.`);
    return buildMessage({ ...message, title: 'Faites vos jeux', color: COLORS.open, rows: buildBettingRows(table) });
}

function buildSpinMessage({ id, round, players }, gif) {
    return buildMessage({
        image: gif,
        name: `roulette-${id}-${round}.gif`,
        description: 'La roue tourne',
        title: 'Rien ne va plus !',
        color: COLORS.open,
        lines: players.map(player => describePlayer({ ...player, isReady: false }, null)),
    });
}

function buildNumbersModal({ id, round }, chip) {
    return new ModalBuilder()
        .setCustomId(`roulette:numbers:${id}:${round}`)
        .setTitle('Miser sur des numéros')
        .addLabelComponents(
            new LabelBuilder()
                .setLabel('Numéros')
                .setDescription('17 (plein), 17-20 (cheval), 16-20 (carré), 13-15 (transversale), 13-18 (sixain)')
                .setTextInputComponent(new TextInputBuilder()
                    .setCustomId('numbers')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('Plusieurs mises : 17, 0, 17-20')
                    .setMaxLength(200)),
            new LabelBuilder()
                .setLabel(`${currency.plural} sur chaque mise`)
                .setTextInputComponent(new TextInputBuilder()
                    .setCustomId('amount')
                    .setStyle(TextInputStyle.Short)
                    .setValue(String(chip))
                    .setMaxLength(6)),
        );
}

module.exports = { buildNumbersModal, buildSpinMessage, buildTableMessage };
