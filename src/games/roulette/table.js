const { createCanvas } = require("@napi-rs/canvas");
const { GOLD, drawChip, drawFelt, drawText, fillCircle, roundRect } = require("../drawing");
const { BETS, getColor, isWinning } = require("./rules");
const { COLORS, drawWheel } = require("./wheel");

// Draws the wheel and the cloth with the chips. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that
const WIDTH = 1200;
const HEIGHT = 800;
const CHIP_RADIUS = 27;

// The chips of each member have their own color, in the order of the seats. The emojis are the same colors for the text of the message
const SEATS = [
    { emoji: '🔵', color: '#1f56d6' },
    { emoji: '🟠', color: '#e8730c' },
    { emoji: '🟣', color: '#7d35c9' },
    { emoji: '🟡', color: '#d9a70f' },
    { emoji: '🟢', color: '#1c9a4b' },
    { emoji: '🔴', color: '#d6203a' },
    { emoji: '🟤', color: '#7a4a2b' },
    { emoji: '⚪', color: '#8b93a5' },
];

// The numbers start after the zero, in 12 columns of 3
const [LEFT, TOP, CELL_WIDTH, CELL_HEIGHT, ZERO_WIDTH, OUTSIDE_HEIGHT] = [50, 368, 79, 86, 74, 62];
const NUMBERS_LEFT = LEFT + ZERO_WIDTH;
const NUMBERS_RIGHT = NUMBERS_LEFT + CELL_WIDTH * 12;
const NUMBERS_BOTTOM = TOP + CELL_HEIGHT * 3;

function getCell(number) {
    if (number === 0) return { x: LEFT, y: TOP, width: ZERO_WIDTH, height: CELL_HEIGHT * 3 };
    return {
        x: NUMBERS_LEFT + Math.floor((number - 1) / 3) * CELL_WIDTH,
        y: TOP + (2 - (number - 1) % 3) * CELL_HEIGHT,
        width: CELL_WIDTH,
        height: CELL_HEIGHT,
    };
}

// The boxes of the outside bets
const BOXES = {};
for (const i of [1, 2, 3]) {
    BOXES[`dozen${i}`] = { x: NUMBERS_LEFT + (i - 1) * CELL_WIDTH * 4, y: NUMBERS_BOTTOM, width: CELL_WIDTH * 4, height: OUTSIDE_HEIGHT, text: `${i === 1 ? '1RE' : `${i}E`} DOUZAINE` };
    BOXES[`column${i}`] = { x: NUMBERS_RIGHT, y: TOP + (3 - i) * CELL_HEIGHT, width: CELL_WIDTH - 1, height: CELL_HEIGHT, text: '2 À 1' };
}
['low', 'even', 'red', 'black', 'odd', 'high'].forEach((key, i) => {
    const text = { low: '1 À 18', even: 'PAIR', odd: 'IMPAIR', high: '19 À 36' }[key];
    BOXES[key] = { x: NUMBERS_LEFT + i * CELL_WIDTH * 2, y: NUMBERS_BOTTOM + OUTSIDE_HEIGHT, width: CELL_WIDTH * 2, height: OUTSIDE_HEIGHT, text };
});

// Where the chips go: in the middle of a box, or on the numbers and the lines between them, as on a real table
function getSpot(key) {
    if (BOXES[key]) {
        const { x, y, width, height } = BOXES[key];
        return { x: x + width / 2, y: y + height / 2 };
    }
    const { numbers } = BETS.get(key);
    const [first, last] = [getCell(numbers[0]), getCell(numbers.at(-1))];
    if (numbers.length === 1) return { x: first.x + first.width / 2, y: first.y + first.height / 2 };
    if (numbers[0] === 0) {
        if (numbers.length === 4) return { x: NUMBERS_LEFT, y: NUMBERS_BOTTOM };
        return { x: NUMBERS_LEFT, y: numbers.length === 2 ? last.y + CELL_HEIGHT / 2 : last.y + CELL_HEIGHT };
    }
    const x = (first.x + last.x + CELL_WIDTH) / 2;
    if (numbers.length === 3 || numbers.length === 6) return { x, y: NUMBERS_BOTTOM };
    return { x, y: (first.y + last.y + CELL_HEIGHT) / 2 };
}

function drawBox(ctx, { x, y, width, height }, color) {
    if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, width, height);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, width, height);
}

function drawDiamond(ctx, { x, y, width, height }, color) {
    const [centerX, centerY] = [x + width / 2, y + height / 2];
    ctx.beginPath();
    ctx.moveTo(centerX - 48, centerY);
    ctx.lineTo(centerX, centerY - 22);
    ctx.lineTo(centerX + 48, centerY);
    ctx.lineTo(centerX, centerY + 22);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
}

// The same for every game, so it is only drawn once
let background;
function getBackground() {
    if (background) return background;
    background = createCanvas(WIDTH, HEIGHT);
    const ctx = background.getContext('2d');
    drawFelt(ctx, WIDTH, HEIGHT);

    for (let number = 0; number <= 36; number++) {
        const cell = getCell(number);
        drawBox(ctx, cell, COLORS[getColor(number)]);
        drawText(ctx, String(number), cell.x + cell.width / 2, cell.y + cell.height / 2, { font: `${number === 0 ? 54 : 42}px TableCard`, color: '#ffffff' });
    }
    for (const [key, box] of Object.entries(BOXES)) {
        drawBox(ctx, box, 'rgba(0, 0, 0, 0.18)');
        if (box.text) drawText(ctx, box.text, box.x + box.width / 2, box.y + box.height / 2, { font: `${key.startsWith('column') ? 22 : 25}px TableTitle`, color: '#ffffff' });
        else drawDiamond(ctx, box, COLORS[key]);
    }
    return background;
}

function drawHistory(ctx, history) {
    if (history.length === 0) return;
    drawText(ctx, 'DERNIERS TIRAGES', 158, 78, { font: '18px TableTitle', color: GOLD });
    history.slice(0, 10).forEach((number, i) => {
        const [x, y] = [74 + (i % 5) * 42, 118 + Math.floor(i / 5) * 46];
        fillCircle(ctx, x, y, 19, i === 0 ? GOLD : 'rgba(255, 255, 255, 0.5)');
        fillCircle(ctx, x, y, 17, COLORS[getColor(number)]);
        drawText(ctx, String(number), x, y + 1, { font: '17px TableText', color: '#ffffff' });
    });
}

function drawResult(ctx, result) {
    const [x, y, width, height] = [962, 78, 168, 178];
    ctx.save();
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = 30;
    ctx.fillStyle = COLORS[getColor(result)];
    roundRect(ctx, x, y, width, height, 24);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 5;
    roundRect(ctx, x, y, width, height, 24);
    ctx.stroke();
    drawText(ctx, String(result), x + width / 2, y + 74, { font: '104px TableCard', color: '#ffffff' });
    drawText(ctx, { red: 'ROUGE', black: 'NOIR', green: 'ZÉRO' }[getColor(result)], x + width / 2, y + 150, { font: '24px TableTitle', color: '#ffffff' });
}

function drawHighlight(ctx, { x, y, width, height }) {
    ctx.save();
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 7;
    ctx.strokeRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
    ctx.restore();
}

// The bets of all the members on the same spot are side by side
function drawBets(ctx, players, result) {
    const spots = new Map();
    for (const { seat, bets } of players) {
        for (const [key, amount] of Object.entries(bets)) {
            if (!spots.has(key)) spots.set(key, []);
            spots.get(key).push({ seat, amount });
        }
    }
    const isLost = key => result !== null && !isWinning(key, result);
    // From top to bottom so the piles overlap well, with the winning ones above the others
    const sorted = [...spots].map(([key, chips]) => ({ key, chips, ...getSpot(key) }))
        .sort((a, b) => isLost(b.key) - isLost(a.key) || a.y - b.y || a.x - b.x);
    for (const { key, chips, x, y } of sorted) {
        const width = key in BOXES && !key.startsWith('column') ? 110 : 44;
        const step = chips.length > 1 ? Math.min(CHIP_RADIUS * 2, width / (chips.length - 1)) : 0;
        ctx.globalAlpha = isLost(key) ? 0.35 : 1;
        chips.forEach(({ seat, amount }, i) => {
            drawChip(ctx, amount, x + (i - (chips.length - 1) / 2) * step, y + 6, CHIP_RADIUS, { color: SEATS[seat].color, thickness: 4 });
        });
        ctx.globalAlpha = 1;
    }
}

// Without a result, the bets are open. `history` starts with the last number
function drawTable({ players, history, result }) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(getBackground(), 0, 0);

    // Only the bottom of the wheel is on the table, with the last number
    ctx.save();
    roundRect(ctx, 25, 25, WIDTH - 50, HEIGHT - 50, 43);
    ctx.clip();
    drawWheel(ctx, WIDTH / 2, 2, 335, result ?? history[0] ?? 0, result !== null);
    ctx.restore();

    drawHistory(ctx, history);
    if (result === null) {
        ['FAITES', 'VOS', 'JEUX'].forEach((word, i) => drawText(ctx, word, 1046, 102 + i * 50, { font: '42px TableTitle', color: GOLD }));
    } else {
        drawResult(ctx, result);
        for (const [key, box] of Object.entries(BOXES)) if (isWinning(key, result)) drawHighlight(ctx, box);
        drawHighlight(ctx, getCell(result));
    }
    drawBets(ctx, players, result);
    return canvas.encode('webp', 90);
}

module.exports = { SEATS, drawTable };
