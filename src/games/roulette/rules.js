// Rules of the game, without Discord nor the database: European wheel, with a single zero

// The numbers in the order of the wheel, clockwise
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

const MIN_BET = 10;
const MAX_STAKE = 1000; // For all the bets of a member on one spin
const MAX_PLAYERS = 8;
const CHIPS = [10, 25, 50, 100, 250, 500, 1000];
const DEFAULT_CHIP = 50;

const NUMBERS = Array.from({ length: 36 }, (_, i) => i + 1);

function getColor(number) {
    if (number === 0) return 'green';
    return RED.has(number) ? 'red' : 'black';
}

// Every possible bet by key, with its name and the numbers it covers. The inside bets have their numbers as key, such as "17-20"
const BETS = new Map([
    ['red', { label: 'Rouge', numbers: NUMBERS.filter(number => RED.has(number)) }],
    ['black', { label: 'Noir', numbers: NUMBERS.filter(number => !RED.has(number)) }],
    ['even', { label: 'Pair', numbers: NUMBERS.filter(number => number % 2 === 0) }],
    ['odd', { label: 'Impair', numbers: NUMBERS.filter(number => number % 2 === 1) }],
    ['low', { label: 'Manque (1-18)', numbers: NUMBERS.filter(number => number <= 18) }],
    ['high', { label: 'Passe (19-36)', numbers: NUMBERS.filter(number => number > 18) }],
]);
for (const i of [1, 2, 3]) {
    const rank = i === 1 ? '1re' : `${i}e`;
    BETS.set(`dozen${i}`, { label: `${rank} douzaine`, numbers: NUMBERS.filter(number => Math.ceil(number / 12) === i) });
    BETS.set(`column${i}`, { label: `${rank} colonne`, numbers: NUMBERS.filter(number => (number - 1) % 3 === i - 1) });
}

// Bets on 3 to 6 numbers can also be written with the first and the last one, such as "13-18"
const SHORTCUTS = new Map();

function addInside(name, numbers) {
    const key = numbers.join('-');
    BETS.set(key, { label: name ? `${name} ${key}` : key, numbers });
    if (numbers.length > 2 && numbers[0] > 0) SHORTCUTS.set(`${numbers[0]}-${numbers.at(-1)}`, key);
}

for (const number of [0, ...NUMBERS]) addInside('', [number]);
for (const number of [1, 2, 3]) addInside('Cheval', [0, number]);
for (const numbers of [[0, 1, 2], [0, 2, 3]]) addInside('Trio', numbers);
addInside('Quatre premiers', [0, 1, 2, 3]);
for (const number of NUMBERS) {
    const isRowStart = number % 3 === 1;
    const hasRight = number % 3 !== 0;
    const hasNextRow = number <= 33;
    if (hasRight) addInside('Cheval', [number, number + 1]);
    if (hasNextRow) addInside('Cheval', [number, number + 3]);
    if (hasRight && hasNextRow) addInside('Carré', [number, number + 1, number + 3, number + 4]);
    if (isRowStart) addInside('Transversale', [number, number + 1, number + 2]);
    if (isRowStart && hasNextRow) addInside('Sixain', [0, 1, 2, 3, 4, 5].map(i => number + i));
}

// Reads bets separated by commas, such as "17, 20-23, 13-18". Returns their keys, and the parts that are not a bet
function parseNumbers(text) {
    const keys = [];
    const invalid = [];
    for (const part of text.split(/[,;\n]/).map(part => part.trim()).filter(Boolean)) {
        const isReadable = /^\d+([\s\-+/]+\d+)*$/.test(part);
        const numbers = [...new Set(part.match(/\d+/g)?.map(Number))].sort((a, b) => a - b);
        const written = numbers.join('-');
        const key = BETS.has(written) ? written : SHORTCUTS.get(written);
        if (isReadable && key) keys.push(key);
        else invalid.push(part);
    }
    return { keys, invalid };
}

const isWinning = (key, result) => BETS.get(key).numbers.includes(result);

// What goes back to the member, bet included: 36 times the bet for a number, 18 times for two...
function getPayout(bets, result) {
    return Object.entries(bets).reduce((sum, [key, amount]) => (
        isWinning(key, result) ? sum + amount * 36 / BETS.get(key).numbers.length : sum
    ), 0);
}

const getStake = bets => Object.values(bets).reduce((sum, amount) => sum + amount, 0);

function describeResult(result) {
    if (result === 0) return '0, vert';
    const names = ['red', 'black', 'even', 'odd'].filter(key => isWinning(key, result)).map(key => BETS.get(key).label.toLowerCase());
    return `${result}, ${names.join(', ')}, ${result <= 18 ? 'manque' : 'passe'}`;
}

module.exports = { BETS, CHIPS, DEFAULT_CHIP, MAX_PLAYERS, MAX_STAKE, MIN_BET, WHEEL, describeResult, getColor, getPayout, getStake, isWinning, parseNumbers };
