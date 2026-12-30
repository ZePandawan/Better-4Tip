const createMines = require("./generator");
const getNeighbors = require("./neighbors");

// Rules of the minesweeper, without Discord nor the database

// The buttons show the grid by zones of this size, so the columns and the rows of the levels must be multiples of it
const ZONE = 5;

// The keys are saved in the database, so they must not change. The games in progress keep the grid they started with
const LEVELS = {
    easy: { name: 'Facile', emoji: '🌱', columns: 5, rows: 5, mineCount: 4, reward: 50 },
    medium: { name: 'Moyen', emoji: '🎋', columns: 10, rows: 10, mineCount: 15, reward: 200 },
    hard: { name: 'Difficile', emoji: '🔥', columns: 15, rows: 15, mineCount: 40, reward: 500 },
    expert: { name: 'Expert', emoji: '💀', columns: 20, rows: 15, mineCount: 62, reward: 1000 },
};

// The games are free, so the rewards create money. Beyond this amount in a day, the wins don't pay anymore
const DAILY_MAX_REWARD = 2000;

const getReward = (level, paidToday) => Math.max(0, Math.min(LEVELS[level].reward, DAILY_MAX_REWARD - paidToday));

const [COVERED, FLAGGED, OPENED] = ['.', 'F', 'O'];

// `cells` has one letter per cell, row by row. The mines are only placed by the first dig, so it never hits one.
// `exploded` lists the mines dug, and `hasFlagged` stays true once a flag was put, even if it was removed
function createGrid(level) {
    const { columns, rows, mineCount } = LEVELS[level];
    return { columns, rows, mineCount, mines: null, cells: COVERED.repeat(columns * rows), exploded: [], hasFlagged: false };
}

const count = (grid, state) => grid.cells.split(state).length - 1;
const countMines = (grid, cell) => getNeighbors(grid, cell).filter(neighbor => grid.mines.includes(neighbor)).length;
const isLost = grid => grid.exploded.length > 0;
const isWon = grid => !isLost(grid) && count(grid, OPENED) === grid.cells.length - grid.mineCount;

// Digs these cells, and everything around those without any mine next to them. The flags protect their cell
function open(grid, targets) {
    const mines = grid.mines ?? createMines(grid, targets[0]);
    const cells = [...grid.cells];
    const exploded = [];
    const queue = [...targets];
    while (queue.length > 0) {
        const cell = queue.pop();
        if (cells[cell] !== COVERED) continue;
        cells[cell] = OPENED;
        if (mines.includes(cell)) exploded.push(cell);
        else if (countMines({ ...grid, mines }, cell) === 0) queue.push(...getNeighbors(grid, cell));
    }
    return { ...grid, mines, cells: cells.join(''), exploded };
}

function setCell(grid, cell, state) {
    const cells = [...grid.cells];
    cells[cell] = state;
    return { ...grid, cells: cells.join('') };
}

// The covered cells around a number that has all its flags, or nothing
function getChordTargets(grid, cell) {
    if (grid.cells[cell] !== OPENED) return [];
    const neighbors = getNeighbors(grid, cell);
    const flags = neighbors.filter(neighbor => grid.cells[neighbor] === FLAGGED).length;
    return flags === countMines(grid, cell) ? neighbors.filter(neighbor => grid.cells[neighbor] === COVERED) : [];
}

// Each move says what the member wanted, so an outdated button does nothing: digging a cell already open changes nothing,
// and neither does removing a flag twice. Returns the same grid when nothing changes
function play(grid, { action, cell }) {
    const state = grid.cells[cell];
    if (!state || isLost(grid) || isWon(grid)) return grid;
    if (action === 'open' && state === COVERED) return open(grid, [cell]);
    if (action === 'flag' && state === COVERED) return { ...setCell(grid, cell, FLAGGED), hasFlagged: true };
    if (action === 'unflag' && state === FLAGGED) return setCell(grid, cell, COVERED);
    if (action === 'chord') {
        const targets = getChordTargets(grid, cell);
        if (targets.length > 0) return open(grid, targets);
    }
    return grid;
}

// What the member may see of a cell. Everything shown on Discord comes from here, so that nothing gives the mines away.
// Once the game is over, `isRevealed` shows them, and the flags that were wrong
function look(grid, cell, isRevealed = false) {
    const state = grid.cells[cell];
    if (state === OPENED) return grid.exploded.includes(cell) ? 'exploded' : countMines(grid, cell);
    const isMine = isRevealed && grid.mines?.includes(cell);
    if (state === FLAGGED) return isRevealed && grid.mines && !isMine ? 'wrong' : 'flag';
    return isMine ? 'mine' : 'covered';
}

// Coordinates as written on the grid, such as C4: a letter for the column, then the number of the row
const getColumnName = column => String.fromCharCode(65 + column);
const getCellName = ({ columns }, cell) => `${getColumnName(cell % columns)}${Math.floor(cell / columns) + 1}`;

// Reads moves such as "B4 C7 !D5", where ! puts or removes a flag. Returns the moves, and the words that aren't a cell of the grid
function parseMoves({ columns, rows }, text) {
    const moves = [];
    const invalid = [];
    for (const word of text.toUpperCase().split(/[\s,;]+/).filter(Boolean)) {
        const [, mark, letter, number] = word.match(/^(!?)([A-Z])(\d{1,2})$/) ?? [];
        const column = letter ? letter.charCodeAt(0) - 65 : columns;
        const row = Number(number) - 1;
        if (column >= columns || !(row >= 0 && row < rows)) invalid.push(word);
        else moves.push({ action: mark ? 'toggle' : 'open', cell: row * columns + column });
    }
    return { moves, invalid };
}

// The moves are played in order. The rest is ignored once the game is over
function playAll(grid, moves) {
    return moves.reduce((current, { action, cell }) => play(current, {
        action: action !== 'toggle' ? action : current.cells[cell] === FLAGGED ? 'unflag' : 'flag',
        cell,
    }), grid);
}

// The zones, numbered row by row
const countZones = ({ columns, rows }) => (columns / ZONE) * (rows / ZONE);
function getZone({ columns }, zone) {
    const perRow = columns / ZONE;
    const [left, top] = [(zone % perRow) * ZONE, Math.floor(zone / perRow) * ZONE];
    const cells = Array.from({ length: ZONE ** 2 }, (_, i) => (top + Math.floor(i / ZONE)) * columns + left + (i % ZONE));
    return { left, top, cells };
}
const getMiddleZone = ({ columns, rows }) => Math.floor(rows / ZONE / 2) * (columns / ZONE) + Math.floor(columns / ZONE / 2);

module.exports = {
    COVERED, DAILY_MAX_REWARD, FLAGGED, LEVELS, ZONE,
    count, countZones, createGrid, getCellName, getChordTargets, getColumnName, getMiddleZone, getReward, getZone, isLost, isWon, look, parseMoves, playAll,
};
