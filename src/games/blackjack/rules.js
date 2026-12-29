const { randomInt } = require("node:crypto");

// Rules of the game, without Discord nor the database. A card is its rank and its suit, such as "TH" for the ten of hearts
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
const SUITS = ['S', 'H', 'D', 'C'];
const DECKS = 6;
const MAX_HANDS = 4;

const MIN_BET = 10;
const MAX_BET = 1000;

function createShoe() {
    const shoe = [];
    for (let i = 0; i < DECKS; i++) {
        for (const suit of SUITS) for (const rank of RANKS) shoe.push(rank + suit);
    }
    for (let i = shoe.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
    }
    return shoe;
}

function getValue(card) {
    if (card[0] === 'A') return 11;
    return Number(card[0]) || 10;
}

// A hand is soft when one of its aces counts for 11
function getTotal(cards) {
    let total = cards.reduce((sum, card) => sum + getValue(card), 0);
    let highAces = cards.filter(card => card[0] === 'A').length;
    while (total > 21 && highAces > 0) {
        total -= 10;
        highAces--;
    }
    return { total, isSoft: highAces > 0 };
}

const isBust = cards => getTotal(cards).total > 21;
const isBlackjack = cards => cards.length === 2 && getTotal(cards).total === 21;
// 21 with two cards after a split is not a blackjack
const isNatural = hand => !hand.isSplit && isBlackjack(hand.cards);

function createGame(bet, shoe = createShoe()) {
    const [first, second, third, fourth, ...rest] = shoe;
    const state = {
        shoe: rest,
        dealer: [second, fourth],
        hands: [{ cards: [first, third], bet, isSplit: false, isDone: false }],
        active: 0,
        insurance: 0,
        phase: 'playing', // insurance, playing or over
        isAbandoned: false,
    };
    if (state.dealer[0][0] === 'A') state.phase = 'insurance';
    else startPlaying(state);
    return state;
}

// The dealer checks their hidden card first, so nobody doubles or splits against a blackjack
function startPlaying(state) {
    state.phase = 'playing';
    if (isBlackjack(state.dealer) || isNatural(state.hands[0])) finish(state);
}

// Each possible move with what it adds to the bet
function getMoves(state) {
    if (state.phase === 'over') return [];
    if (state.phase === 'insurance') {
        return [{ name: 'insure', cost: Math.floor(state.hands[0].bet / 2) }, { name: 'decline', cost: 0 }];
    }

    const { cards, bet } = state.hands[state.active];
    const moves = [{ name: 'hit', cost: 0 }, { name: 'stand', cost: 0 }];
    if (cards.length === 2) {
        moves.push({ name: 'double', cost: bet });
        if (getValue(cards[0]) === getValue(cards[1]) && state.hands.length < MAX_HANDS) moves.push({ name: 'split', cost: bet });
    }
    return moves;
}

// Returns the state after the move, which must be one of getMoves
function play(previous, move) {
    const state = structuredClone(previous);
    const hand = state.hands[state.active];

    if (move === 'insure' || move === 'decline') {
        if (move === 'insure') state.insurance = Math.floor(hand.bet / 2);
        startPlaying(state);
        return state;
    }

    if (move === 'stand') {
        hand.isDone = true;
    } else if (move === 'hit') {
        hand.cards.push(state.shoe.shift());
    } else if (move === 'double') {
        hand.bet *= 2;
        hand.cards.push(state.shoe.shift());
        hand.isDone = true;
    } else if (move === 'split') {
        const isAces = hand.cards[0][0] === 'A';
        // Split aces only get one card each
        const hands = hand.cards.map(card => ({ cards: [card, state.shoe.shift()], bet: hand.bet, isSplit: true, isDone: isAces }));
        state.hands.splice(state.active, 1, ...hands);
    }

    for (const played of state.hands) {
        if (getTotal(played.cards).total >= 21) played.isDone = true;
    }
    const next = state.hands.findIndex(({ isDone }) => !isDone);
    if (next === -1) finish(state);
    else state.active = next;
    return state;
}

// Stands on every hand of a member who left
function abandon(previous) {
    let state = { ...previous, isAbandoned: true };
    if (state.phase === 'insurance') state = play(state, 'decline');
    while (state.phase !== 'over') state = play(state, 'stand');
    return state;
}

function getResult(hand, dealer) {
    if (isBust(hand.cards)) return 'bust';
    if (isNatural(hand) !== isBlackjack(dealer)) return isNatural(hand) ? 'blackjack' : 'lose';
    const difference = getTotal(hand.cards).total - getTotal(dealer).total;
    if (difference === 0) return 'push';
    return difference > 0 || isBust(dealer) ? 'win' : 'lose';
}

// What goes back to the member, bet included
function getPayout(result, bet) {
    if (result === 'blackjack') return bet + Math.floor(bet * 1.5);
    if (result === 'win') return bet * 2;
    return result === 'push' ? bet : 0;
}

function finish(state) {
    state.phase = 'over';
    // The dealer only draws when a hand is still to beat, and stands on every 17
    if (state.hands.some(hand => !isBust(hand.cards) && !isNatural(hand))) {
        while (getTotal(state.dealer).total < 17) state.dealer.push(state.shoe.shift());
    }
    for (const hand of state.hands) {
        hand.result = getResult(hand, state.dealer);
        hand.payout = getPayout(hand.result, hand.bet);
    }
}

const getStake = ({ hands, insurance }) => hands.reduce((sum, { bet }) => sum + bet, insurance);

function getTotalPayout({ phase, hands, insurance, dealer }) {
    if (phase !== 'over') return 0;
    // The insurance pays 2 to 1
    return hands.reduce((sum, { payout }) => sum + payout, isBlackjack(dealer) ? insurance * 3 : 0);
}

module.exports = { MIN_BET, MAX_BET, createGame, getMoves, play, abandon, getTotal, getStake, getTotalPayout, isBlackjack, isBust, isNatural };
