const path = require("node:path");
const { GlobalFonts } = require("@napi-rs/canvas");

// What the drawings of all the games share
const GOLD = '#e8b64c';
const INK = { S: '#14161f', C: '#14161f', H: '#c4162a', D: '#c4162a' };

// The fonts come with the bot, so the tables look the same on every computer
const fontsDir = path.resolve(__dirname, '../assets/fonts');
GlobalFonts.registerFromPath(path.join(fontsDir, 'cinzel-latin-700-normal.woff2'), 'TableTitle');
GlobalFonts.registerFromPath(path.join(fontsDir, 'montserrat-latin-800-normal.woff2'), 'TableText');
GlobalFonts.registerFromPath(path.join(fontsDir, 'playfair-display-latin-900-normal.woff2'), 'TableCard');

// Runs the drawing with its own origin, then restores the context
function at(ctx, x, y, draw, { scale = 1, angle = 0 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    draw();
    ctx.restore();
}

function fillCircle(ctx, x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
}

function fillEllipse(ctx, x, y, radiusX, radiusY, color, angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, angle, 0, Math.PI * 2);
    ctx.fill();
}

function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
}

function drawText(ctx, text, x, y, { font, color, align = 'center' }) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
}

// French puts special spaces in numbers, which the fonts don't have
const formatNumber = number => number.toLocaleString('fr-FR').replace(/\s/g, ' ');

// Centered on x and y, in a square of this size
function drawSuit(ctx, suit, x, y, size, color = INK[suit]) {
    at(ctx, x, y, () => {
        ctx.fillStyle = color;
        ctx.beginPath();
        if (suit === 'D') {
            ctx.moveTo(0, -52);
            ctx.quadraticCurveTo(16, -22, 40, 0);
            ctx.quadraticCurveTo(16, 22, 0, 52);
            ctx.quadraticCurveTo(-16, 22, -40, 0);
            ctx.quadraticCurveTo(-16, -22, 0, -52);
        } else if (suit === 'H') {
            ctx.moveTo(0, 50);
            ctx.bezierCurveTo(-18, 22, -50, 4, -50, -20);
            ctx.bezierCurveTo(-50, -54, -10, -56, 0, -24);
            ctx.bezierCurveTo(10, -56, 50, -54, 50, -20);
            ctx.bezierCurveTo(50, 4, 18, 22, 0, 50);
        } else {
            if (suit === 'S') {
                ctx.moveTo(0, -52);
                ctx.bezierCurveTo(12, -24, 48, -8, 48, 16);
                ctx.bezierCurveTo(48, 42, 14, 42, 4, 20);
                ctx.lineTo(-4, 20);
                ctx.bezierCurveTo(-14, 42, -48, 42, -48, 16);
                ctx.bezierCurveTo(-48, -8, -12, -24, 0, -52);
            } else {
                for (const [cx, cy] of [[0, -26], [-25, 10], [25, 10]]) {
                    ctx.moveTo(cx + 23, cy);
                    ctx.arc(cx, cy, 23, 0, Math.PI * 2);
                }
                ctx.rect(-10, -14, 20, 30);
            }
            // The stem
            ctx.moveTo(-3, 6);
            ctx.quadraticCurveTo(-3, 40, -20, 50);
            ctx.lineTo(20, 50);
            ctx.quadraticCurveTo(3, 40, 3, 6);
        }
        ctx.fill();
    }, { scale: size / 104 });
}

// Head of a panda of about 100 x 90, the mascot of the cards
function drawPanda(ctx) {
    const [dark, light] = ['#14161f', '#fffdf7'];
    for (const side of [-1, 1]) {
        fillCircle(ctx, side * 34, -32, 17, dark);
        fillCircle(ctx, side * 34, -31, 8, '#3a3f52');
    }
    fillEllipse(ctx, 0, 0, 48, 42, dark);
    fillEllipse(ctx, 0, 0, 45, 39, light);
    for (const side of [-1, 1]) {
        fillEllipse(ctx, side * 18, -2, 11, 14, dark, side * 0.5);
        fillCircle(ctx, side * 16, -3, 4.5, light);
        fillCircle(ctx, side * 15.5, -2.5, 2.4, dark);
        fillEllipse(ctx, side * 29, 15, 6, 4, '#f3b3b3');
    }
    fillEllipse(ctx, 0, 11, 6, 4, dark);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.quadraticCurveTo(-3, 23, -10, 20);
    ctx.moveTo(0, 14);
    ctx.quadraticCurveTo(3, 23, 10, 20);
    ctx.stroke();
}

function drawPill(ctx, text, x, y, { size, color, background, border }) {
    ctx.font = `${size}px TableText`;
    const width = Math.max(ctx.measureText(text).width + size * 1.1, size * 2);
    const height = size * 1.55;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = background;
    roundRect(ctx, x - width / 2, y - height / 2, width, height, height / 2);
    ctx.fill();
    ctx.restore();
    if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 3;
        ctx.stroke();
    }
    drawText(ctx, text, x, y + size * 0.04, { font: `${size}px TableText`, color });
}

const getChipColor = bet => [[1000, '#e0a92e'], [500, '#6d2fb5'], [100, '#1b1d27'], [50, '#1f56d6']].find(([min]) => bet >= min)?.[1] ?? '#c4162a';

// Without a color, it depends on the bet, as in a casino
function drawChip(ctx, bet, x, y, radius, { color = getChipColor(bet), thickness = 7 } = {}) {
    const layers = Math.min(4, 1 + Math.floor(Math.log10(bet)));
    for (let layer = 0; layer < layers; layer++) {
        at(ctx, x, y - layer * thickness, () => {
            ctx.save();
            if (layer === 0) {
                ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
                ctx.shadowBlur = 12;
                ctx.shadowOffsetY = 6;
            }
            fillCircle(ctx, 0, 0, 50, color);
            ctx.restore();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 11;
            for (let i = 0; i < 8; i++) {
                ctx.beginPath();
                ctx.arc(0, 0, 43, i * Math.PI / 4 - 0.17, i * Math.PI / 4 + 0.17);
                ctx.stroke();
            }
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, 0, 50, 0, Math.PI * 2);
            ctx.stroke();
        }, { scale: radius / 50 });
    }
    at(ctx, x, y - (layers - 1) * thickness, () => {
        fillCircle(ctx, 0, 0, 35, '#fffdf7');
        const text = formatNumber(bet);
        drawText(ctx, text, 0, 1, { font: `${text.length > 3 ? 20 : 27}px TableText`, color: '#14161f' });
    }, { scale: radius / 50 });
}

function drawArcText(ctx, text, centerX, centerY, radius, font, color) {
    ctx.font = font;
    const widths = [...text].map(letter => ctx.measureText(letter).width + 3);
    let angle = widths.reduce((sum, width) => sum + width, 0) / radius / 2;
    [...text].forEach((letter, i) => {
        const half = widths[i] / radius / 2;
        angle -= half;
        at(ctx, centerX + Math.sin(-angle) * radius, centerY + Math.cos(angle) * radius, () => {
            drawText(ctx, letter, 0, 0, { font, color });
        }, { angle });
        angle -= half;
    });
}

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

// The wooden rim and the cloth
function drawFelt(ctx, width, height) {
    const rim = ctx.createLinearGradient(0, 0, 0, height);
    rim.addColorStop(0, '#5b3418');
    rim.addColorStop(0.5, '#2f1809');
    rim.addColorStop(1, '#4a2912');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    roundRect(ctx, 22, 22, width - 44, height - 44, 46);
    ctx.clip();
    const felt = ctx.createRadialGradient(width / 2, 300, 60, width / 2, 380, 760);
    felt.addColorStop(0, '#16845a');
    felt.addColorStop(0.55, '#0b5a3c');
    felt.addColorStop(1, '#04281b');
    ctx.fillStyle = felt;
    ctx.fillRect(0, 0, width, height);
    // The suits, barely visible in the cloth
    for (let row = 0; row < 9; row++) {
        for (let column = 0; column < 13; column++) {
            const suit = ['S', 'H', 'C', 'D'][(row + column) % 4];
            drawSuit(ctx, suit, 60 + column * 96 + (row % 2) * 48 - 24, 60 + row * 88, 30, 'rgba(255, 255, 255, 0.028)');
        }
    }
    ctx.restore();

    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 5;
    roundRect(ctx, 22, 22, width - 44, height - 44, 46);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.5;
    roundRect(ctx, 34, 34, width - 68, height - 68, 36);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

module.exports = { GOLD, INK, at, drawArcText, drawChip, drawFelt, drawGlow, drawPanda, drawPanel, drawPill, drawSuit, drawText, fillCircle, fillEllipse, formatNumber, roundRect, verticalGradient, withShadow };
