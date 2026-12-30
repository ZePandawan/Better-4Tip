const { createCanvas } = require("@napi-rs/canvas");
const { GOLD, at, drawFelt, drawPanda, drawPanel, drawPill, drawText, fillCircle, formatNumber, roundRect, verticalGradient, withShadow } = require("../drawing");
const { FLAGGED, LEVELS, ZONE, count, getColumnName, getZone, look } = require("./rules");

// Draws the grids. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that
const WIDTH = 1200;
const HEIGHT = 800;
const BOARD = { x: 88, y: 84, height: 660 };
const PANEL_RIGHT = 1158;

// The classic colors of the numbers, from 1 to 8
const NUMBERS = ['#1f56d6', '#1b7d3c', '#d0202f', '#4a1f9e', '#8a2b0d', '#0d7f86', '#14161f', '#6b7280'];
const COVERED = ['#55c088', '#47b07a'];
const OPENED = ['#f6ecd2', '#ecdfbf'];
const RESULT_COLORS = { won: '#5dea93', lost: '#ff6b78', abandoned: '#d5dae3' };

function getLayout({ columns, rows }) {
    const size = BOARD.height / rows;
    const width = size * columns;
    const left = BOARD.x + width + 34;
    return { size, width, panel: { x: left, width: PANEL_RIGHT - left } };
}

// The drawings below are centered on 0, in a cell of 100 x 100
function drawMine(ctx) {
    ctx.strokeStyle = '#14161f';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
        const [x, y] = [Math.cos(i * Math.PI / 4) * 36, Math.sin(i * Math.PI / 4) * 36];
        ctx.beginPath();
        ctx.moveTo(-x, -y);
        ctx.lineTo(x, y);
        ctx.stroke();
    }
    fillCircle(ctx, 0, 0, 27, '#14161f');
    fillCircle(ctx, -9, -10, 7, '#ffffff');
}

function drawFlag(ctx) {
    ctx.fillStyle = '#14161f';
    ctx.fillRect(-13, -34, 7, 62);
    roundRect(ctx, -27, 25, 36, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#e0263a';
    ctx.beginPath();
    ctx.moveTo(-8, -36);
    ctx.lineTo(33, -17);
    ctx.lineTo(-8, 3);
    ctx.fill();
}

function drawCross(ctx) {
    ctx.lineCap = 'round';
    for (const [color, lineWidth] of [['#ffffff', 19], ['#d0202f', 10]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(-32, -32);
        ctx.lineTo(32, 32);
        ctx.moveTo(32, -32);
        ctx.lineTo(-32, 32);
        ctx.stroke();
    }
}

function drawCell(ctx, content, shade) {
    const isOpened = typeof content === 'number' || content === 'exploded';
    ctx.fillStyle = content === 'exploded' ? '#e8394b' : (isOpened ? OPENED : COVERED)[shade];
    ctx.fillRect(-50, -50, 100.5, 100.5); // Slightly more, so that no line shows between two cells
    if (!isOpened) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(-50, -50, 100, 7);
        ctx.fillStyle = 'rgba(0, 40, 20, 0.28)';
        ctx.fillRect(-50, 43, 100, 7);
    }
    if (content > 0) drawText(ctx, String(content), 0, 4, { font: '68px TableText', color: NUMBERS[content - 1] });
    if (content === 'mine' || content === 'exploded') drawMine(ctx);
    if (content === 'flag' || content === 'wrong') drawFlag(ctx);
    if (content === 'wrong') drawCross(ctx);
}

// The columns and rows of the zone shown on the buttons are in gold
function drawCoordinates(ctx, { columns, rows }, size, zone) {
    const isInZone = (index, start) => zone && index >= start && index < start + ZONE;
    const draw = (text, x, y, isActive) => drawText(ctx, text, x, y, {
        font: `${isActive ? 26 : 22}px TableText`,
        color: isActive ? '#ffd86b' : 'rgba(255, 255, 255, 0.62)',
    });
    for (let column = 0; column < columns; column++) draw(getColumnName(column), BOARD.x + (column + 0.5) * size, BOARD.y - 24, isInZone(column, zone?.left));
    for (let row = 0; row < rows; row++) draw(String(row + 1), BOARD.x - 26, BOARD.y + (row + 0.5) * size, isInZone(row, zone?.top));
}

function drawCounter(ctx, x, y, icon, text) {
    at(ctx, x, y, () => {
        fillCircle(ctx, 0, 0, 50, '#f6ecd2');
        icon(ctx);
    }, { scale: 0.52 });
    drawText(ctx, text, x + 42, y + 2, { font: '40px TableText', color: '#ffffff', align: 'left' });
}

// What can be won, then how the game ended
function getSummary({ reward, payout, result }) {
    if (result === 'won') return ['GAGNÉ', `+${formatNumber(payout)}`];
    if (result === 'lost') return ['PERDU', 'BOUM !'];
    if (result === 'abandoned') return ['TERMINÉ', 'ABANDON'];
    return ['À GAGNER', formatNumber(reward)];
}

function drawSidePanel(ctx, { x, width }, { grid, level, reward, payout, result }) {
    const center = x + width / 2;
    const isNarrow = width < 250;
    drawPanel(ctx, x, BOARD.y, width, BOARD.height, 24, 'rgba(2, 30, 18, 0.66)');
    withShadow(ctx, () => fillCircle(ctx, center, 178, 66, GOLD));
    fillCircle(ctx, center, 178, 60, '#0b5a3c');
    at(ctx, center, 184, () => drawPanda(ctx), { scale: 0.98 });

    const title = verticalGradient(ctx, 270, 310, ['#fff6d2', '#f3c65a']);
    drawText(ctx, 'DÉMINEUR', center, 290, { font: `${isNarrow ? 24 : 44}px TableTitle`, color: title });
    drawPill(ctx, LEVELS[level].name.toUpperCase(), center, 350, { size: 22, color: '#14161f', background: GOLD });

    const flags = count(grid, FLAGGED);
    const iconX = center - 46;
    drawCounter(ctx, iconX, 446, drawMine, String(grid.mineCount));
    drawCounter(ctx, iconX, 524, drawFlag, String(flags));

    ctx.fillStyle = 'rgba(232, 182, 76, 0.4)';
    ctx.fillRect(x + 22, 588, width - 44, 2);
    const [label, value] = getSummary({ reward, payout, result });
    drawText(ctx, label, center, 624, { font: `${isNarrow ? 18 : 22}px TableText`, color: '#ffffff' });
    drawText(ctx, value, center, 672, { font: `${isNarrow ? 28 : 56}px TableText`, color: RESULT_COLORS[result] ?? '#ffcf4a' });
}

// `result` is null until the game is over, then won, lost or abandoned
function drawBoard({ grid, level, reward, payout, zone, result }) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    drawFelt(ctx, WIDTH, HEIGHT);
    const { size, width, panel } = getLayout(grid);
    const area = result ? null : getZone(grid, zone);

    withShadow(ctx, () => {
        roundRect(ctx, BOARD.x - 8, BOARD.y - 8, width + 16, BOARD.height + 16, 12);
        ctx.fillStyle = RESULT_COLORS[result] ?? GOLD;
        ctx.fill();
    });
    for (let cell = 0; cell < grid.cells.length; cell++) {
        const [column, row] = [cell % grid.columns, Math.floor(cell / grid.columns)];
        const [x, y] = [BOARD.x + (column + 0.5) * size, BOARD.y + (row + 0.5) * size];
        at(ctx, x, y, () => drawCell(ctx, look(grid, cell, Boolean(result)), (column + row) % 2), { scale: size / 100 });
    }
    drawCoordinates(ctx, grid, size, area);
    if (area && grid.cells.length > area.cells.length) {
        roundRect(ctx, BOARD.x + area.left * size, BOARD.y + area.top * size, ZONE * size, ZONE * size, 6);
        for (const [color, lineWidth] of [['#14161f', 13], ['#ffd86b', 7]]) {
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
        }
    }
    drawSidePanel(ctx, panel, { grid, level, reward, payout, result });
    return canvas.encode('webp', 90);
}

module.exports = drawBoard;
