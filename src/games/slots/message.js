const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder } = require("discord.js");
const currency = require("../../config/currency");
const { describeUnlocked } = require("../../services/achievements");
const { drawMachine } = require("./machine");
const { MAX_BET, MIN_BET, SYMBOLS, getJackpotShare, getLine, getRow } = require("./rules");

const COLORS = { spinning: 0xe8b64c, win: 0x35c46f, lose: 0xd63a4a };

function describeLine({ symbol, count, multiplier }, share) {
    const { emoji, many } = SYMBOLS[symbol];
    const line = `${emoji.repeat(count)} ${count} ${many} : mise × ${multiplier}`;
    return share > 0 ? `${line}, plus **${currency.format(share)}** du jackpot` : line;
}

const describeJackpot = (jackpot, bet) => `-# Jackpot du serveur : **${currency.format(jackpot)}** · trois pandas t'en donnent ${currency.format(getJackpotShare(jackpot, bet))} avec cette mise`;

// The member and the bet are in the buttons, so they still work after a restart of the bot
function buildButtons({ userId, bet }, balance) {
    const half = Math.max(Math.floor(bet / 2), MIN_BET);
    const double = Math.min(bet * 2, MAX_BET);
    return new ActionRowBuilder().addComponents([
        ['again', 'Relancer', bet, ButtonStyle.Primary],
        ['half', 'Baisser', half, ButtonStyle.Secondary],
        ['double', 'Monter', double, ButtonStyle.Secondary],
    ].map(([action, label, amount, style]) => new ButtonBuilder()
        .setCustomId(`machine-a-sous:${action}:${userId}:${amount}`)
        .setLabel(`${label} (${currency.format(amount)})`)
        .setStyle(style)
        .setDisabled(balance < amount || (action !== 'again' && amount === bet))));
}

function buildMessage({ userId }, { image, name, description, title, color, lines, buttons }) {
    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### Machine à sous de <@${userId}>`))
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://${name}`)
            .setDescription(description)))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent([`## ${title}`, ...lines].join('\n')));
    if (buttons) container.addActionRowComponents(buttons);
    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: [new AttachmentBuilder(image, { name })],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

const describeMoney = (bet, balance) => `Mise : **${currency.format(bet)}** · Solde : **${currency.format(balance)}**`;

// While the reels turn, the result stays secret
function buildSpinMessage(spin, balance, gif) {
    return buildMessage(spin, {
        image: gif,
        name: `machine-${spin.id}.gif`,
        description: 'Les rouleaux tournent',
        title: 'Les rouleaux tournent...',
        color: COLORS.spinning,
        lines: [describeMoney(spin.bet, balance), describeJackpot(spin.jackpotBefore, spin.bet)],
    });
}

async function buildResultMessage(spin, balance) {
    const { id, bet, payout, jackpotAfter } = spin;
    const stops = JSON.parse(spin.stops);
    const line = getLine(stops);
    const share = line?.hasJackpot ? payout - bet * line.multiplier : 0;
    const profit = payout - bet;
    const title = profit > 0 ? `${line.hasJackpot ? 'JACKPOT' : 'Gagné'} ! +${currency.format(profit)}` : `Perdu : -${currency.format(bet)}`;
    return buildMessage(spin, {
        image: await drawMachine({ stops, jackpot: jackpotAfter, bet, payout }),
        name: `machine-${id}.webp`,
        description: `Rouleaux : ${getRow(stops).map(symbol => SYMBOLS[symbol].one).join(', ')}`,
        title,
        color: profit > 0 ? COLORS.win : COLORS.lose,
        lines: [line && describeLine(line, share), describeMoney(bet, balance), describeUnlocked(JSON.parse(spin.unlocked)), describeJackpot(jackpotAfter, bet)].filter(Boolean),
        buttons: buildButtons(spin, balance),
    });
}

module.exports = { buildResultMessage, buildSpinMessage };
