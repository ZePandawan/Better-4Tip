// The cells that touch this one, up to eight
function getNeighbors({ columns, rows }, cell) {
    const [column, row] = [cell % columns, Math.floor(cell / columns)];
    const neighbors = [];
    for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++) {
        for (let x = Math.max(0, column - 1); x <= Math.min(columns - 1, column + 1); x++) {
            if (x !== column || y !== row) neighbors.push(y * columns + x);
        }
    }
    return neighbors;
}

module.exports = getNeighbors;
