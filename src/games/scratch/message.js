const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder } = require("discord.js");
const currency = require("../../config/currency");
const { describeUnlocked } = require("../../services/achievements");
const { SYMBOLS } = require("../slots/rules");
const drawCard = require("./card");
const { BOXES, CARDS, TO_FIND, count, getPrize, getVisibleBoxes, getWinRate, getWinningSymbol } = require("./rules");

const COLORS = { playing: 0xe8b64c, win: 0x35c46f, push: 0xd5dae3, lose: 0xd63a4a };
const COLUMNS = 3;

// Only from the visible boxes: the best symbol that is one box away from winning
function getStatus({ kind, price, payout, finished }, boxes) {
    if (!finished) {
        const close = CARDS[kind].prizes.find(({ symbol }) => count(boxes, symbol) === TO_FIND - 1);
        if (!close) return { title: `Trouve ${TO_FIND} symboles identiques`, color: COLORS.playing };
        return { title: `Encore un ${SYMBOLS[close.symbol].emoji} pour ${currency.format(getPrize(kind, close.symbol))}`, color: COLORS.playing };
    }
    if (payout === 0) return { title: `Perdu : -${currency.format(price)}`, color: COLORS.lose };
    if (payout === price) return { title: 'Remboursé : tu récupères le prix du ticket', color: COLORS.push };
    const isBest = getWinningSymbol(boxes) === CARDS[kind].prizes[0].symbol;
    return { title: `${isBest ? 'GROS LOT' : 'Gagné'} ! +${currency.format(payout - price)}`, color: COLORS.win };
}

// The card is in the buttons, so they still work after a restart of the bot. Nothing in them tells what a box hides
function buildBoxButtons({ id }, boxes) {
    const buttons = boxes.map((symbol, box) => {
        const button = new ButtonBuilder().setCustomId(`grattage:box:${id}:${box}`);
        if (symbol) return button.setEmoji(SYMBOLS[symbol].emoji).setStyle(ButtonStyle.Secondary).setDisabled(true);
        return button.setLabel(String(box + 1)).setStyle(ButtonStyle.Primary);
    });
    const rows = [];
    for (let i = 0; i < BOXES; i += COLUMNS) rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + COLUMNS)));
    rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder()
        .setCustomId(`grattage:all:${id}`)
        .setLabel('Tout gratter')
        .setStyle(ButtonStyle.Success)));
    return rows;
}

const buildBuyButtons = (card, balance) => new ActionRowBuilder().addComponents(Object.entries(CARDS).map(([kind, { name, emoji, price }]) => new ButtonBuilder()
    .setCustomId(`grattage:buy:${card.userId}:${kind}`)
    .setEmoji(emoji)
    .setLabel(`${name} (${currency.format(price)})`)
    .setStyle(kind === card.kind ? ButtonStyle.Primary : ButtonStyle.Secondary)
    .setDisabled(balance < price)));

async function buildMessage(card, balance) {
    const { id, userId, kind, price, finished } = card;
    const scratched = JSON.parse(card.scratched);
    // Once the card is finished, the boxes that were left are uncovered too
    const boxes = finished ? JSON.parse(card.boxes) : getVisibleBoxes(JSON.parse(card.boxes), scratched);
    const { title, color } = getStatus(card, boxes);

    const image = await drawCard({ id, kind, boxes, last: finished ? null : scratched.at(-1) ?? null, payout: finished ? card.payout : null });
    const name = `grattage-${id}-${finished ? 'fin' : scratched.length}.webp`;
    // Read by screen readers, so the covered boxes must stay secret there too
    const description = boxes.map((symbol, box) => `Case ${box + 1} : ${symbol ? SYMBOLS[symbol].one : 'à gratter'}`).join('. ');

    const winners = Math.round(getWinRate(kind) * 100);
    const lines = [
        `Prix : **${currency.format(price)}** · Solde : **${currency.format(balance)}**`,
        card.isAbandoned && '-# Sans réponse de ta part, le bot a gratté la fin du ticket.',
        describeUnlocked(JSON.parse(card.unlocked)),
        !finished && `-# ${winners} % de ces tickets sont gagnants ou remboursés`,
    ];

    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### Ticket ${CARDS[kind].name} de <@${userId}>`))
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://${name}`)
            .setDescription(description)))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent([`## ${title}`, ...lines.filter(Boolean)].join('\n')))
        .addActionRowComponents(finished ? [buildBuyButtons(card, balance)] : buildBoxButtons(card, boxes));

    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: [new AttachmentBuilder(image, { name })],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

module.exports = buildMessage;
