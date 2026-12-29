const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, TextDisplayBuilder } = require("discord.js");
const currency = require("../../config/currency");
const { describeUnlocked } = require("../../services/achievements");
const drawTable = require("./table");
const { SIDE_BETS, getMoves, getSidePayout, getSideStake, getStake, getTotal, getTotalPayout, isBlackjack } = require("./rules");

const COLORS = { playing: 0xe8b64c, win: 0x35c46f, push: 0xd5dae3, lose: 0xd63a4a };

const BUTTONS = {
    hit: { label: 'Tirer', style: ButtonStyle.Primary },
    stand: { label: 'Rester', style: ButtonStyle.Success },
    double: { label: 'Doubler', style: ButtonStyle.Secondary },
    split: { label: 'Séparer', style: ButtonStyle.Secondary },
    insure: { label: "Prendre l'assurance", style: ButtonStyle.Primary },
    decline: { label: 'Sans assurance', style: ButtonStyle.Secondary },
};

const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
const describeCards = cards => `${cards.map(([rank, suit]) => `${rank === 'T' ? '10' : rank}${SUIT_SYMBOLS[suit]}`).join(' ')} (${getTotal(cards).total})`;

// The side bets are settled as soon as the cards are dealt, so their result is never secret
function describeSideBets({ sideBets = {} }) {
    return Object.entries(sideBets).map(([key, { bet, result, payout }]) => {
        const { name, labels, odds } = SIDE_BETS[key];
        if (!result) return `${name} : perdu (-${currency.format(bet)})`;
        return `**${name} : ${labels[result]} X${odds[result]} (+${currency.format(payout - bet)})**`;
    });
}

function getStatus(state, isRevealing) {
    if (isRevealing) return { title: 'Le croupier joue...', color: COLORS.playing };
    if (state.phase === 'insurance') return { title: 'Le croupier montre un as. Une assurance ?', color: COLORS.playing };
    if (state.phase === 'playing') {
        return { title: state.hands.length > 1 ? `À toi de jouer : main ${state.active + 1} sur ${state.hands.length}` : 'À toi de jouer', color: COLORS.playing };
    }

    const profit = getTotalPayout(state) - getStake(state);
    const hasBlackjack = state.hands.some(({ result }) => result === 'blackjack');
    if (profit > 0) return { title: `${hasBlackjack ? 'Blackjack' : 'Gagné'} ! +${currency.format(profit)}`, color: COLORS.win };
    if (profit === 0) return { title: getSideStake(state) > 0 ? 'Ni gain ni perte' : 'Égalité, tu récupères ta mise', color: COLORS.push };
    const title = isBlackjack(state.dealer) ? 'Blackjack du croupier' : 'Perdu';
    return { title: `${title} : -${currency.format(-profit)}`, color: COLORS.lose };
}

function buildButtons({ id, version, bet }, state, balance, isRevealing) {
    const row = new ActionRowBuilder();
    if (state.phase === 'over') {
        const stake = bet + getSideStake(state); // The side bets are placed again too
        return row.addComponents(new ButtonBuilder()
            .setCustomId(`blackjack:replay:${id}:${version}`)
            .setLabel(`Rejouer (${currency.format(stake)})`)
            .setStyle(ButtonStyle.Primary)
            .setDisabled(isRevealing || balance < stake));
    }
    // The game and its version are in the buttons, so they still work after a restart of the bot
    return row.addComponents(getMoves(state).map(({ name, cost }) => new ButtonBuilder()
        .setCustomId(`blackjack:${name}:${id}:${version}`)
        .setLabel(cost > 0 ? `${BUTTONS[name].label} (-${currency.format(cost)})` : BUTTONS[name].label)
        .setStyle(BUTTONS[name].style)
        .setDisabled(balance < cost)));
}

// `shown` is the number of dealer cards face up. While they are revealed one by one, the result stays secret
async function buildMessage(game, balance, shown = null) {
    const { userId } = game;
    const state = JSON.parse(game.state);
    const isRevealing = shown !== null;
    const isOver = state.phase === 'over';
    const shownCards = shown ?? (isOver ? state.dealer.length : 1);

    const { title, color } = getStatus(state, isRevealing);
    const image = await drawTable(state, { shown: shownCards, withResults: isOver && !isRevealing });
    const name = `blackjack-${game.id}-${game.version}-${shownCards}${isRevealing ? '-r' : ''}.webp`;
    // Read by screen readers, so the hidden card must stay hidden there too
    const description = [
        `Croupier : ${describeCards(state.dealer.slice(0, shownCards))}`,
        ...state.hands.map(({ cards }, i) => `Main ${i + 1} : ${describeCards(cards)}`),
    ].join('. ').slice(0, 1000);

    const details = [`Mise : **${currency.format(getStake(state))}**`];
    // The balance already includes the winnings of the hands, which would give the result away
    details.push(`Solde : **${currency.format(balance - (isRevealing ? getTotalPayout(state) - getSidePayout(state) : 0))}**`);
    const notes = [];
    if (state.isAbandoned && !isRevealing) notes.push('-# Sans réponse de ta part, tu es resté sur tes cartes.');
    if (state.unlocked && !isRevealing) notes.push(describeUnlocked(state.unlocked));

    const container = new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### Blackjack de <@${userId}>`))
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://${name}`)
            .setDescription(description)))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent([`## ${title}`, details.join(' · '), ...describeSideBets(state), ...notes].join('\n')))
        .addActionRowComponents(buildButtons(game, state, balance, isRevealing));

    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: [new AttachmentBuilder(image, { name })],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

module.exports = buildMessage;
