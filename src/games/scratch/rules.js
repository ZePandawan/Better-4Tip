const { randomInt } = require("node:crypto");
const { SYMBOLS } = require("../slots/rules");

// Rules of the scratch cards, without Discord nor the database: nine boxes, and three identical symbols win their prize

const BOXES = 9;
const TO_FIND = 3;
const DRAWS = 10000;

// What each card can win, the best prize first. `chance` is out of DRAWS, and the payout is the price times the multiplier.
// The rest of the cards lose. The kinds are saved in the database, so they must not change
const CARDS = {
    bamboo: {
        name: 'Bambou', emoji: '🎋', price: 50,
        prizes: [
            { symbol: 'panda', multiplier: 50, chance: 20 },
            { symbol: 'seven', multiplier: 10, chance: 120 },
            { symbol: 'lantern', multiplier: 5, chance: 300 },
            { symbol: 'coin', multiplier: 3, chance: 600 },
            { symbol: 'bamboo', multiplier: 2, chance: 1200 },
            { symbol: 'sakura', multiplier: 1, chance: 1400 },
        ],
    },
    lantern: {
        name: 'Lanterne', emoji: '🏮', price: 200,
        prizes: [
            { symbol: 'panda', multiplier: 75, chance: 18 },
            { symbol: 'seven', multiplier: 25, chance: 60 },
            { symbol: 'lantern', multiplier: 10, chance: 160 },
            { symbol: 'coin', multiplier: 4, chance: 450 },
            { symbol: 'bamboo', multiplier: 2, chance: 1000 },
            { symbol: 'sakura', multiplier: 1, chance: 1200 },
        ],
    },
    gold: {
        name: "Panda d'or", emoji: '🐼', price: 1000,
        prizes: [
            { symbol: 'panda', multiplier: 50, chance: 32 },
            { symbol: 'seven', multiplier: 25, chance: 60 },
            { symbol: 'lantern', multiplier: 10, chance: 170 },
            { symbol: 'coin', multiplier: 5, chance: 300 },
            { symbol: 'bamboo', multiplier: 2, chance: 1000 },
            { symbol: 'sakura', multiplier: 1, chance: 1200 },
        ],
    },
};

const getPrize = (kind, symbol) => CARDS[kind].price * CARDS[kind].prizes.find(prize => prize.symbol === symbol).multiplier;

function shuffle(items) {
    const shuffled = [...items];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// The prize is drawn first, then the boxes are filled to match it: any other symbol is there twice at most
function createCard(kind) {
    let draw = randomInt(DRAWS);
    const prize = CARDS[kind].prizes.find(({ chance }) => (draw -= chance) < 0);
    const others = Object.keys(SYMBOLS).filter(symbol => symbol !== prize?.symbol);
    const winning = prize ? Array(TO_FIND).fill(prize.symbol) : [];
    const boxes = shuffle([...winning, ...shuffle([...others, ...others]).slice(0, BOXES - winning.length)]);
    return { boxes, payout: prize ? getPrize(kind, prize.symbol) : 0 };
}

const count = (boxes, symbol) => boxes.filter(other => other === symbol).length;

// The symbol found three times, or null. The boxes still covered are null
const getWinningSymbol = boxes => Object.keys(SYMBOLS).find(symbol => count(boxes, symbol) >= TO_FIND) ?? null;

// The boxes as the member sees them, with null for those still covered. Everything shown on Discord comes from here
const getVisibleBoxes = (boxes, scratched) => boxes.map((symbol, box) => scratched.includes(box) ? symbol : null);

// Part of the prices that goes back to the members in the long run. Above 1, the card would create money
const getReturn = kind => CARDS[kind].prizes.reduce((sum, { multiplier, chance }) => sum + multiplier * chance, 0) / DRAWS;

// Part of the cards that win something, the price at least
const getWinRate = kind => CARDS[kind].prizes.reduce((sum, { chance }) => sum + chance, 0) / DRAWS;

module.exports = { BOXES, CARDS, TO_FIND, count, createCard, getPrize, getReturn, getVisibleBoxes, getWinRate, getWinningSymbol };
