// Rules of the game, without Discord nor the database: three reels, and only the middle row counts

const MIN_BET = 10;
const MAX_BET = 1000;

// The jackpot of the server grows with a part of the lost bets. Three pandas win a share of it in proportion to the bet:
// all of it with MAX_BET, a tenth of it with a tenth of MAX_BET. So a small bet is worth as much as a big one, for its price
const JACKPOT_START = 10000; // Also the least it can hold: a big win can't leave it empty
const JACKPOT_RATE = 0.1;

const SYMBOLS = {
    panda: { emoji: '🐼', one: 'panda', many: 'pandas' },
    seven: { emoji: '7️⃣', one: 'sept', many: 'sept' },
    lantern: { emoji: '🏮', one: 'lanterne', many: 'lanternes' },
    coin: { emoji: '🪙', one: 'pièce', many: 'pièces' },
    bamboo: { emoji: '🎋', one: 'bambou', many: 'bambous' },
    sakura: { emoji: '🌸', one: 'fleur de cerisier', many: 'fleurs de cerisier' },
};

// The symbols around each reel, which stops anywhere with the same chance. Each one has 2 pandas, 2 sevens, 3 lanterns,
// 3 coins, 4 bamboos and 4 flowers. Changing them, or LINES, changes how much the machine gives back (see getReturn)
const REELS = [
    ['panda', 'sakura', 'bamboo', 'lantern', 'sakura', 'coin', 'bamboo', 'seven', 'sakura', 'lantern', 'bamboo', 'panda', 'coin', 'sakura', 'lantern', 'bamboo', 'seven', 'coin'],
    ['sakura', 'coin', 'bamboo', 'seven', 'sakura', 'lantern', 'panda', 'bamboo', 'sakura', 'coin', 'lantern', 'bamboo', 'seven', 'sakura', 'coin', 'bamboo', 'panda', 'lantern'],
    ['bamboo', 'panda', 'sakura', 'lantern', 'bamboo', 'coin', 'sakura', 'seven', 'bamboo', 'lantern', 'sakura', 'coin', 'panda', 'bamboo', 'sakura', 'seven', 'lantern', 'coin'],
];

// What wins, wherever the symbols are in the row. The payout is the bet times the multiplier, bet included
const LINES = [
    { symbol: 'panda', count: 3, multiplier: 50, hasJackpot: true },
    { symbol: 'seven', count: 3, multiplier: 50 },
    { symbol: 'lantern', count: 3, multiplier: 20 },
    { symbol: 'coin', count: 3, multiplier: 15 },
    { symbol: 'bamboo', count: 3, multiplier: 10 },
    { symbol: 'sakura', count: 3, multiplier: 5 },
    { symbol: 'panda', count: 2, multiplier: 3 },
    { symbol: 'seven', count: 2, multiplier: 2 },
    { symbol: 'sakura', count: 2, multiplier: 2 },
];

const getRow = stops => stops.map((stop, reel) => REELS[reel][stop]);

// The winning line, or null
function getLine(stops) {
    const row = getRow(stops);
    return LINES.find(({ symbol, count }) => row.filter(other => other === symbol).length === count) ?? null;
}

const getJackpotShare = (jackpot, bet) => Math.floor(jackpot * bet / MAX_BET);

// What the member receives, bet included, and what the jackpot becomes
function settle(stops, bet, jackpot) {
    const line = getLine(stops);
    if (!line) return { payout: 0, share: 0, jackpot: jackpot + Math.floor(bet * JACKPOT_RATE) };
    const share = line.hasJackpot ? getJackpotShare(jackpot, bet) : 0;
    return { payout: bet * line.multiplier + share, share, jackpot: Math.max(jackpot - share, JACKPOT_START) };
}

// Part of the bets that goes back to the members in the long run, for any bet: `lines` from the multipliers, `jackpot` from the
// lost bets put in it, and `refill` (at most) from bringing it back to JACKPOT_START. Above 1 in total, the machine would create money
function getReturn() {
    const total = REELS.reduce((product, reel) => product * reel.length, 1);
    const result = { lines: 0, jackpot: 0, refill: 0 };
    for (let a = 0; a < REELS[0].length; a++) {
        for (let b = 0; b < REELS[1].length; b++) {
            for (let c = 0; c < REELS[2].length; c++) {
                const line = getLine([a, b, c]);
                if (!line) result.jackpot += JACKPOT_RATE / total;
                else result.lines += line.multiplier / total;
                if (line?.hasJackpot) result.refill += JACKPOT_START / MAX_BET / total;
            }
        }
    }
    return result;
}

module.exports = { JACKPOT_START, LINES, MAX_BET, MIN_BET, REELS, SYMBOLS, getJackpotShare, getLine, getReturn, getRow, settle };
