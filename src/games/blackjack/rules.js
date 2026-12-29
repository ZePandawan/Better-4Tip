const { randomInt } = require("node:crypto");

// Rules of the game, without Discord nor the database. A card is its rank and its suit, such as "TH" for the ten of hearts
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
const SUITS = ['S', 'H', 'D', 'C'];
const DECKS = 6;
const MAX_HANDS = 4;

const MIN_BET = 10;
const MAX_BET = 1000;
const MAX_SIDE_BET = 500;

// Bets on the first two cards of the member, and on the visible card of the dealer for the 21+3.
// They are settled as soon as the cards are dealt, whatever happens next. A win gives the bet back, plus `odds` times the bet
const SIDE_BETS = {
    pair: {
        name: 'Paire',
        getResult: getPairResult,
        odds: { perfect: 25, colored: 12, mixed: 6 },
        labels: { perfect: 'Paire parfaite', colored: 'Même couleur', mixed: 'Paire mixte' },
    },
    trio: {
        name: '21+3',
        getResult: getTrioResult,
        odds: { suitedTrips: 100, straightFlush: 40, trips: 30, straight: 10, flush: 5 },
        labels: { suitedTrips: 'Brelan assorti', straightFlush: 'Quinte flush', trips: 'Brelan', straight: 'Suite', flush: 'Couleur' },
    },
};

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

const isRed = card => 'HD'.includes(card[1]);

// Returns the best result among the odds of the side bet, or null if it is lost
function getPairResult([first, second]) {
    if (first[0] !== second[0]) return null;
    if (first[1] === second[1]) return 'perfect';
    return isRed(first) === isRed(second) ? 'colored' : 'mixed';
}

function getTrioResult(cards, dealerCard) {
    const trio = [...cards, dealerCard];
    const isFlush = trio.every(card => card[1] === trio[0][1]);
    if (trio.every(card => card[0] === trio[0][0])) return isFlush ? 'suitedTrips' : 'trips';
    const [low, middle, high] = trio.map(card => RANKS.indexOf(card[0])).sort((a, b) => a - b);
    // The ace is before the 2 or after the king
    const isStraight = (middle === low + 1 && high === low + 2) || (low === 0 && middle === 11 && high === 12);
    if (isStraight) return isFlush ? 'straightFlush' : 'straight';
    return isFlush ? 'flush' : null;
}

// `amounts` is the bet by key of SIDE_BETS. Those without a bet are left out
function settleSideBets(amounts, cards, dealerCard) {
    const settled = {};
    for (const [key, { getResult, odds }] of Object.entries(SIDE_BETS)) {
        const bet = amounts[key];
        if (!bet) continue;
        const result = getResult(cards, dealerCard);
        settled[key] = { bet, result, payout: result ? bet * (odds[result] + 1) : 0 };
    }
    return settled;
}

// Share of the side bets given back in the long run, counted on every possible deal
function getSideReturn(key) {
    const { getResult, odds } = SIDE_BETS[key];
    const cards = RANKS.flatMap(rank => SUITS.map(suit => rank + suit));
    let total = 0;
    for (const first of cards) {
        for (const second of cards) {
            const secondCount = DECKS - (second === first);
            for (const third of cards) {
                const result = getResult([first, second], third);
                if (result) total += DECKS * secondCount * (DECKS - (third === first) - (third === second)) * (odds[result] + 1);
            }
        }
    }
    const count = DECKS * cards.length;
    return total / (count * (count - 1) * (count - 2));
}

function createGame(bet, sideBets = {}, shoe = createShoe()) {
    const [first, second, third, fourth, ...rest] = shoe;
    const state = {
        shoe: rest,
        dealer: [second, fourth],
        hands: [{ cards: [first, third], bet, isSplit: false, isDone: false }],
        active: 0,
        insurance: 0,
        sideBets: settleSideBets(sideBets, [first, third], second),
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

// The games started before the side bets existed don't have `sideBets`
const getSideStake = ({ sideBets = {} }) => Object.values(sideBets).reduce((sum, { bet }) => sum + bet, 0);
const getSidePayout = ({ sideBets = {} }) => Object.values(sideBets).reduce((sum, { payout }) => sum + payout, 0);

const getStake = state => state.hands.reduce((sum, { bet }) => sum + bet, state.insurance + getSideStake(state));

// What has gone back to the member up to now: the side bets are paid first, and the rest once the game is over
function getTotalPayout(state) {
    const { phase, hands, insurance, dealer } = state;
    if (phase !== 'over') return getSidePayout(state);
    // The insurance pays 2 to 1
    return hands.reduce((sum, { payout }) => sum + payout, getSidePayout(state) + (isBlackjack(dealer) ? insurance * 3 : 0));
}

module.exports = {
    MIN_BET, MAX_BET, MAX_SIDE_BET, SIDE_BETS,
    createGame, getMoves, play, abandon,
    getTotal, getStake, getSideStake, getSidePayout, getTotalPayout, getSideReturn,
    isBlackjack, isBust, isNatural,
};
