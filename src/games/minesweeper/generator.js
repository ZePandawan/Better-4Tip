const { randomInt } = require("node:crypto");
const getNeighbors = require("./neighbors");

// Places the mines so that the grid can be finished by logic alone, without ever having to guess

const MAX_ATTEMPTS = 2000;
const ATTEMPTS_PER_GRID = 25;

function shuffle(items) {
    const shuffled = [...items];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// Plays the grid from this first cell without guessing, and returns the cells that logic couldn't settle: none if the grid is fair
function findUnsolved(neighbors, mines, mineCount, start) {
    const total = neighbors.length;
    const isOpen = new Uint8Array(total);
    const isMine = new Uint8Array(total); // Only those that were deduced
    const numbers = neighbors.map(cells => cells.reduce((sum, cell) => sum + mines[cell], 0));
    let settled = 0;

    const open = first => {
        const queue = [first];
        while (queue.length > 0) {
            const cell = queue.pop();
            if (isOpen[cell]) continue;
            isOpen[cell] = 1;
            settled++;
            if (numbers[cell] === 0) queue.push(...neighbors[cell]);
        }
    };
    const mark = cell => {
        if (isMine[cell]) return;
        isMine[cell] = 1;
        settled++;
    };
    const isUnknown = cell => !isOpen[cell] && !isMine[cell];
    const listUnknown = () => neighbors.map((_, cell) => cell).filter(isUnknown);

    open(start);
    while (settled < total) {
        const before = settled;
        // What each number says about the unknown cells around it
        const clues = [];
        for (let cell = 0; cell < total; cell++) {
            if (!isOpen[cell] || numbers[cell] === 0) continue;
            const cells = neighbors[cell].filter(isUnknown);
            if (cells.length === 0) continue;
            const left = numbers[cell] - neighbors[cell].filter(neighbor => isMine[neighbor]).length;
            if (left === 0) cells.forEach(open);
            else if (left === cells.length) cells.forEach(mark);
            else clues.push({ cells, left });
        }
        if (settled > before) continue;

        // Two clues that share cells: if the second one needs all its own cells to be mines to make up the difference,
        // they are, and the cells that only the first one has are safe
        for (const a of clues) {
            for (const b of clues) {
                if (a === b || !b.cells.some(cell => a.cells.includes(cell))) continue;
                const onlyB = b.cells.filter(cell => !a.cells.includes(cell));
                if (b.left - a.left !== onlyB.length) continue;
                onlyB.forEach(mark);
                a.cells.filter(cell => !b.cells.includes(cell)).forEach(open);
            }
            if (settled > before) break; // The other clues are outdated
        }
        if (settled > before) continue;

        // The number of mines left can settle the last cells
        const unknown = listUnknown();
        const left = mineCount - isMine.reduce((sum, value) => sum + value, 0);
        if (left === 0) unknown.forEach(open);
        else if (left === unknown.length) unknown.forEach(mark);
        else return unknown;
    }
    return [];
}

// Returns the cells of the mines. The first cell and those around it never have any
function createMines({ columns, rows, mineCount }, start) {
    const neighbors = Array.from({ length: columns * rows }, (_, cell) => getNeighbors({ columns, rows }, cell));
    const allowed = neighbors.map((_, cell) => cell).filter(cell => cell !== start && !neighbors[start].includes(cell));
    let mines;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        if (attempt % ATTEMPTS_PER_GRID === 0) {
            mines = new Uint8Array(columns * rows);
            shuffle(allowed).slice(0, mineCount).forEach(cell => { mines[cell] = 1; });
        }
        const unsolved = findUnsolved(neighbors, mines, mineCount, start);
        if (unsolved.length === 0) break;
        // Only the part where logic got stuck is mixed again, which is much faster than starting over
        const values = shuffle(unsolved.map(cell => mines[cell]));
        unsolved.forEach((cell, i) => { mines[cell] = values[i]; });
    }
    return allowed.filter(cell => mines[cell]);
}

module.exports = createMines;
module.exports.findUnsolved = findUnsolved;
