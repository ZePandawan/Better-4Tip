const { createCanvas } = require("@napi-rs/canvas");
const { CARD_BACKS, COLORS } = require("../config/shop");
const drawCardBack = require("../games/blackjack/backs");
const { GOLD, at, drawFelt, drawPanda, drawText, fillCircle, roundRect } = require("../games/drawing");

const WIDTH = 1200;

function drawBacks() {
    const canvas = createCanvas(WIDTH, 420);
    const ctx = canvas.getContext('2d');
    drawFelt(ctx, WIDTH, 420);
    const step = (WIDTH - 100) / CARD_BACKS.length;
    const scale = Math.min(0.78, (step - 20) / 200);
    CARD_BACKS.forEach(({ key, name }, i) => {
        const x = 50 + step * (i + 0.5);
        at(ctx, x - 100 * scale, 80, () => {
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
            ctx.shadowBlur = 16;
            ctx.shadowOffsetY = 7;
            ctx.fillStyle = '#ffffff';
            roundRect(ctx, 0, 0, 200, 280, 16);
            ctx.fill();
            ctx.restore();
            drawCardBack(ctx, key);
        }, { scale });
        drawText(ctx, name, x, 340, { font: '22px TableText', color: GOLD });
    });
    return canvas.encode('webp', 90);
}

// Each color as a name in a Discord chat
function drawColors() {
    const columns = 4;
    const rows = Math.ceil(COLORS.length / columns);
    const [cellWidth, cellHeight] = [(WIDTH - 60) / columns, 110];
    const height = rows * cellHeight + 40;
    const canvas = createCanvas(WIDTH, height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#313338';
    ctx.fillRect(0, 0, WIDTH, height);
    COLORS.forEach(({ name, hex }, i) => {
        const x = 30 + (i % columns) * cellWidth;
        const y = 20 + (Math.floor(i / columns) + 0.5) * cellHeight;
        fillCircle(ctx, x + 42, y, 34, hex);
        at(ctx, x + 42, y + 3, () => drawPanda(ctx), { scale: 0.52 });
        drawText(ctx, name, x + 92, y, { font: '32px TableText', color: hex, align: 'left' });
    });
    return canvas.encode('webp', 90);
}

const DRAWINGS = { backs: drawBacks, colors: drawColors };

// The same for every member, so each one is only drawn once
const previews = new Map();

// Picture of a section, or null for the roles
async function getPreview(section) {
    if (!DRAWINGS[section]) return null;
    if (!previews.has(section)) previews.set(section, await DRAWINGS[section]());
    return previews.get(section);
}

module.exports = getPreview;
