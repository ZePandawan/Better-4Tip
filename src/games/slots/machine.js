const { createCanvas } = require("@napi-rs/canvas");
const { GOLD, at, drawFelt, drawPanda, drawText, fillCircle, formatNumber, roundRect } = require("../drawing");
const { LINES, REELS, getLine, getRow } = require("./rules");
const { drawSymbol } = require("./symbols");

// Draws the machine. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that
const WIDTH = 1200;
const HEIGHT = 800;

const CABINET = { x: 338, y: 100, width: 664, height: 652 };
const CENTER = CABINET.x + CABINET.width / 2;
const [REEL_WIDTH, REEL_GAP, REEL_TOP, CELL] = [188, 14, 292, 116];
const REEL_HEIGHT = CELL * 3;
const LINE_Y = REEL_TOP + REEL_HEIGHT / 2;
const getReelX = reel => CENTER - (REEL_WIDTH * 3 + REEL_GAP * 2) / 2 + reel * (REEL_WIDTH + REEL_GAP);
const LEVER = { x: 1052, y: 470, length: 190 };
const BOARD = { x: 56, y: 100, width: 254, height: 652, top: 164, row: 63 };
const NO_REEL = -1;

function verticalGradient(ctx, top, bottom, colors) {
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    return gradient;
}

function drawPanel(ctx, x, y, width, height, radius, fill, border = 4) {
    roundRect(ctx, x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = border;
    ctx.stroke();
}

function withShadow(ctx, draw) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    draw();
    ctx.restore();
}

const drawScreen = (ctx, x, y, width, height) => drawPanel(ctx, x, y, width, height, 14, verticalGradient(ctx, y, y + height, ['#060203', '#26080c']), 3);

// What wins, on the left of the machine
function drawBoard(ctx) {
    const { x, y, width, height, top, row } = BOARD;
    withShadow(ctx, () => drawPanel(ctx, x, y, width, height, 24, verticalGradient(ctx, y, y + height, ['#5a0c18', '#2b060d'])));
    drawText(ctx, 'GAINS', x + width / 2, y + 34, { font: '30px TableTitle', color: GOLD });
    LINES.forEach(({ symbol, count, multiplier, hasJackpot }, i) => {
        const middle = top + (i + 0.5) * row;
        if (i > 0) {
            ctx.fillStyle = 'rgba(232, 182, 76, 0.25)';
            ctx.fillRect(x + 18, top + i * row, width - 36, 1.5);
        }
        for (let j = 0; j < count; j++) drawSymbol(ctx, symbol, x + 40 + j * 47, middle, 44);
        const right = { align: 'right', color: '#ffffff' };
        drawText(ctx, `×${multiplier}`, x + width - 18, hasJackpot ? middle - 9 : middle, { font: '30px TableText', ...right });
        if (hasJackpot) drawText(ctx, '+ JACKPOT', x + width - 18, middle + 18, { font: '13px TableText', ...right, color: '#ffd86b' });
    });
}

function drawCabinet(ctx) {
    const { x, y, width, height } = CABINET;
    // The base of the lever
    withShadow(ctx, () => drawPanel(ctx, x + width - 20, LEVER.y - 46, 90, 92, 18, verticalGradient(ctx, LEVER.y - 46, LEVER.y + 46, ['#a3632f', '#4a2510'])));
    withShadow(ctx, () => drawPanel(ctx, x, y, width, height, 54, verticalGradient(ctx, y, y + height, ['#e02a3c', '#a30f22', '#5e0713']), 6));
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    roundRect(ctx, x + 13, y + 13, width - 26, height - 26, 42);
    ctx.stroke();
    ctx.globalAlpha = 1;

    at(ctx, CENTER, y - 6, () => drawPanda(ctx), { scale: 1.15 });
    drawText(ctx, 'PANDA', CENTER - 178, y + 64, { font: '46px TableTitle', color: '#ffe9b0' });
    drawText(ctx, 'JACKPOT', CENTER + 170, y + 64, { font: '46px TableTitle', color: '#ffe9b0' });
    drawScreen(ctx, CENTER - 190, y + 100, 380, 72);

    withShadow(ctx, () => drawPanel(ctx, getReelX(0) - 14, REEL_TOP - 14, REEL_WIDTH * 3 + REEL_GAP * 2 + 28, REEL_HEIGHT + 28, 26, verticalGradient(ctx, REEL_TOP, REEL_TOP + REEL_HEIGHT, ['#f6dc9a', '#a86f10', '#f6dc9a'])));
    drawScreen(ctx, CENTER - 296, 672, 286, 60);
    drawScreen(ctx, CENTER + 10, 672, 286, 60);
    drawText(ctx, 'MISE', CENTER - 278, 703, { font: '20px TableTitle', color: GOLD, align: 'left' });
    drawText(ctx, 'GAIN', CENTER + 28, 703, { font: '20px TableTitle', color: GOLD, align: 'left' });
}

// Drawn once by scale: the background, the shade on the reels, and the symbols of each reel on a long strip
const layers = new Map();
function getLayers(scale) {
    if (layers.has(scale)) return layers.get(scale);
    const create = (width, height, draw) => {
        const canvas = createCanvas(Math.round(width * scale), Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        draw(ctx);
        return canvas;
    };
    const created = {
        background: create(WIDTH, HEIGHT, ctx => {
            drawFelt(ctx, WIDTH, HEIGHT);
            drawBoard(ctx);
            drawCabinet(ctx);
        }),
        shade: create(REEL_WIDTH, REEL_HEIGHT, ctx => {
            const shade = verticalGradient(ctx, 0, REEL_HEIGHT, ['rgba(30, 8, 4, 0.75)', 'rgba(30, 8, 4, 0.12)', 'rgba(30, 8, 4, 0)', 'rgba(30, 8, 4, 0.12)', 'rgba(30, 8, 4, 0.75)']);
            ctx.fillStyle = shade;
            ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
        }),
        // The first symbols are repeated at the end, so any position can be cut from the strip in one piece
        strips: REELS.map(reel => create(REEL_WIDTH, CELL * (reel.length + 4), ctx => {
            ctx.fillStyle = '#fbf4e2';
            ctx.fillRect(0, 0, REEL_WIDTH, CELL * (reel.length + 4));
            for (let i = 0; i < reel.length + 4; i++) drawSymbol(ctx, reel[i % reel.length], REEL_WIDTH / 2, (i + 0.5) * CELL, 98);
        })),
    };
    layers.set(scale, created);
    return created;
}

// `position` is the symbol in the middle row, with decimals between two symbols. `blur` is the distance covered by the picture, in symbols
function drawReel(ctx, scale, reel, position, blur) {
    const { shade, strips } = getLayers(scale);
    const x = getReelX(reel);
    const { length } = REELS[reel];
    ctx.save();
    roundRect(ctx, x, REEL_TOP, REEL_WIDTH, REEL_HEIGHT, 12);
    ctx.clip();
    const copies = blur > 0.15 ? 4 : 1;
    for (let i = 0; i < copies; i++) {
        const top = (((position - 1 + i / copies * blur) % length) + length) % length;
        // Each copy weighs the same in the mix
        ctx.globalAlpha = 1 / (i + 1);
        ctx.drawImage(strips[reel], 0, top * CELL * scale, REEL_WIDTH * scale, REEL_HEIGHT * scale, x, REEL_TOP, REEL_WIDTH, REEL_HEIGHT);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(shade, x, REEL_TOP, REEL_WIDTH, REEL_HEIGHT);
    ctx.restore();
}

// `pull` goes from 0 (up) to 1 (down)
function drawLever(ctx, pull) {
    const end = LEVER.y - LEVER.length * Math.cos(pull * Math.PI * 0.8);
    fillCircle(ctx, LEVER.x, LEVER.y, 24, '#2f1809');
    ctx.lineCap = 'round';
    for (const [color, width] of [['#5d6270', 18], ['#c9ced9', 12], ['#ffffff', 4]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(LEVER.x, LEVER.y);
        ctx.lineTo(LEVER.x, end);
        ctx.stroke();
    }
    ctx.lineCap = 'butt';
    const ball = ctx.createRadialGradient(LEVER.x - 11, end - 12, 3, LEVER.x, end, 34);
    ball.addColorStop(0, '#ff9aa2');
    ball.addColorStop(0.35, '#e3192f');
    ball.addColorStop(1, '#7a0614');
    fillCircle(ctx, LEVER.x, end, 33, ball);
}

// The bulbs around the cabinet: one out of two is on, or all of them after a win
function drawBulbs(ctx, phase, isWin) {
    const { x, y, width, height } = CABINET;
    const spots = [];
    for (let i = 0; i < 12; i++) {
        const top = y + 66 + i * (height - 132) / 11;
        spots.push([x + 13, top], [x + width - 13, top]);
    }
    spots.forEach(([bulbX, bulbY], i) => {
        const isOn = isWin || (Math.floor(i / 2) + phase) % 2 === 0;
        if (isOn) fillCircle(ctx, bulbX, bulbY, 12, 'rgba(255, 226, 122, 0.35)');
        fillCircle(ctx, bulbX, bulbY, 7, isOn ? '#fff3bf' : '#8a5a1c');
    });
}

function drawGlow(ctx, x, y, width, height, radius) {
    ctx.save();
    ctx.shadowColor = '#ffd86b';
    ctx.shadowBlur = 26;
    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 7;
    roundRect(ctx, x, y, width, height, radius);
    ctx.stroke();
    ctx.stroke();
    ctx.restore();
}

function drawArrows(ctx) {
    for (const [x, side] of [[getReelX(0) - 16, 1], [getReelX(2) + REEL_WIDTH + 16, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x - side * 14, LINE_Y - 20);
        ctx.lineTo(x + side * 20, LINE_Y);
        ctx.lineTo(x - side * 14, LINE_Y + 20);
        ctx.closePath();
        ctx.fillStyle = '#ffd86b';
        ctx.fill();
        ctx.strokeStyle = '#7a0614';
        ctx.lineWidth = 3;
        ctx.stroke();
    }
}

// Draws one picture of the machine. `reels` has the position and the blur of each reel. Once they have stopped, `stops` shows the result
function paintMachine(ctx, scale, { reels, jackpot, bet, stops = null, payout = 0, pull = 0, phase = 0, waitingReel = NO_REEL }) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.drawImage(getLayers(scale).background, 0, 0, WIDTH, HEIGHT);
    const line = stops && getLine(stops);
    drawBulbs(ctx, phase, Boolean(line));
    drawLever(ctx, pull);
    drawText(ctx, formatNumber(jackpot), CENTER, CABINET.y + 138, { font: '50px TableText', color: '#ffcf4a' });
    drawText(ctx, formatNumber(bet), CENTER - 30, 703, { font: '34px TableText', color: '#ffffff', align: 'right' });
    if (stops) drawText(ctx, formatNumber(payout), CENTER + 276, 703, { font: '34px TableText', color: line ? '#7dff9b' : '#ffffff', align: 'right' });

    reels.forEach(({ position, blur }, reel) => drawReel(ctx, scale, reel, position, blur));
    if (waitingReel !== NO_REEL) drawGlow(ctx, getReelX(waitingReel), REEL_TOP, REEL_WIDTH, REEL_HEIGHT, 12);
    if (line) {
        getRow(stops).forEach((symbol, reel) => {
            const y = LINE_Y - CELL / 2;
            if (symbol === line.symbol) {
                drawGlow(ctx, getReelX(reel) + 4, y, REEL_WIDTH - 8, CELL, 14);
            } else {
                ctx.fillStyle = 'rgba(30, 8, 4, 0.45)';
                ctx.fillRect(getReelX(reel), y, REEL_WIDTH, CELL);
            }
        });
        const { x, width, top, row } = BOARD;
        drawGlow(ctx, x + 9, top + LINES.indexOf(line) * row + 3, width - 18, row - 6, 12);
    }
    drawArrows(ctx);
    ctx.restore();
}

// The picture of a finished spin
function drawMachine({ stops, jackpot, bet, payout }) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    paintMachine(canvas.getContext('2d'), 1, { reels: stops.map(position => ({ position, blur: 0 })), jackpot, bet, stops, payout });
    return canvas.encode('webp', 90);
}

module.exports = { HEIGHT, NO_REEL, WIDTH, drawMachine, paintMachine };
