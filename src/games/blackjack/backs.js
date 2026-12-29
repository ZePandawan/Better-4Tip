const { GOLD, at, drawPanda, drawSuit, fillCircle, fillEllipse, roundRect } = require("../drawing");

// Backs of the cards, sold in the shop (names and prices in src/config/shop.js).
// `colors` is the background, `pattern` draws over it, and `medal` is the circle behind the panda

function drawLines(ctx, color, draw, width = 1.5) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    draw();
    ctx.stroke();
}

function drawLattice(ctx) {
    drawLines(ctx, 'rgba(232, 182, 76, 0.45)', () => {
        for (let i = -280; i < 480; i += 22) {
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 280, 280);
            ctx.moveTo(i, 280);
            ctx.lineTo(i + 280, 0);
        }
    });
}

function drawBamboo(ctx) {
    for (const [x, shift, color] of [[30, 0, '#7ccf6a'], [58, 30, '#4fa84a'], [100, 12, '#5fb957'], [142, 38, '#4fa84a'], [170, 8, '#7ccf6a']]) {
        for (let y = shift - 50; y < 280; y += 50) {
            ctx.fillStyle = color;
            roundRect(ctx, x - 6, y + 1.5, 12, 47, 4);
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.fillRect(x - 3, y + 5, 2.5, 38);
        }
        for (let y = shift + 50; y < 280; y += 100) {
            for (const side of [-1, 1]) fillEllipse(ctx, x + side * 15, y - 7, 13, 4.5, '#a4e08a', side * -0.5);
        }
    }
}

function drawFlower(ctx, x, y, size, angle) {
    at(ctx, x, y, () => {
        for (let i = 0; i < 5; i++) {
            at(ctx, 0, 0, () => {
                fillEllipse(ctx, 0, -10, 6.5, 9.5, '#fff0f6');
                fillEllipse(ctx, 0, -6, 3, 5, '#ff9cc4');
            }, { angle: i * Math.PI * 2 / 5 });
        }
        fillCircle(ctx, 0, 0, 3.2, '#c2185b');
    }, { scale: size, angle });
}

function drawSakura(ctx) {
    drawLines(ctx, '#6b2b3f', () => {
        ctx.moveTo(0, 62);
        ctx.quadraticCurveTo(70, 66, 130, 18);
        ctx.moveTo(62, 58);
        ctx.quadraticCurveTo(82, 74, 104, 72);
        ctx.moveTo(200, 218);
        ctx.quadraticCurveTo(130, 214, 70, 262);
        ctx.moveTo(138, 222);
        ctx.quadraticCurveTo(118, 206, 96, 208);
    }, 5);
    const flowers = [[34, 54, 1.1, 0], [76, 48, 0.9, 0.6], [112, 32, 1.2, 0.3], [104, 72, 0.8, 0], [150, 40, 0.7, 0.9], [28, 92, 0.6, 0.4]];
    for (const [x, y, size, angle] of flowers) {
        drawFlower(ctx, x, y, size, angle);
        drawFlower(ctx, 200 - x, 280 - y, size, angle + 0.5);
    }
}

function drawSuits(ctx) {
    for (let row = 0; row < 10; row++) {
        for (let column = 0; column < 7; column++) {
            const suit = ['S', 'H', 'C', 'D'][(row + column) % 4];
            drawSuit(ctx, suit, 16 + column * 30 + (row % 2) * 15 - 8, 16 + row * 28, 15, 'rgba(255, 214, 140, 0.5)');
        }
    }
}

function drawNight(ctx) {
    // Always the same stars, spread by the golden ratio
    for (let i = 1; i < 90; i++) {
        const x = (i * 0.618034 % 1) * 200;
        const y = (i * 0.754878 % 1) * 280;
        fillCircle(ctx, x, y, 0.6 + (i % 4) * 0.4, i % 7 === 0 ? GOLD : 'rgba(255, 255, 255, 0.85)');
    }
    fillCircle(ctx, 154, 48, 21, '#ffe9ad');
    fillCircle(ctx, 163, 42, 18, '#1a1450');
    for (const [y, color] of [[244, 'rgba(120, 90, 220, 0.35)'], [256, 'rgba(10, 8, 40, 0.8)']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, 280);
        ctx.lineTo(0, y);
        for (const [dx, dy] of [[45, -26], [80, 2], [125, -18], [165, 6], [200, -14]]) ctx.lineTo(dx, y + dy);
        ctx.lineTo(200, 280);
        ctx.fill();
    }
}

function drawRays(ctx) {
    ctx.fillStyle = 'rgba(255, 248, 214, 0.5)';
    for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12;
        ctx.beginPath();
        ctx.moveTo(100, 140);
        ctx.lineTo(100 + Math.cos(angle - 0.06) * 200, 140 + Math.sin(angle - 0.06) * 200);
        ctx.lineTo(100 + Math.cos(angle + 0.06) * 200, 140 + Math.sin(angle + 0.06) * 200);
        ctx.fill();
    }
    drawLines(ctx, 'rgba(122, 83, 16, 0.55)', () => {
        for (const radius of [72, 78]) {
            ctx.moveTo(100 + radius, 140);
            ctx.arc(100, 140, radius, 0, Math.PI * 2);
        }
    }, 2);
    for (const [x, y] of [[36, 40], [164, 40], [36, 240], [164, 240]]) drawSuit(ctx, 'D', x, y, 26, '#7a5310');
}

const DESIGNS = {
    classic: { colors: ['#1b46e0', '#001673'], pattern: drawLattice, border: GOLD, medal: '#001673' },
    bamboo: { colors: ['#1c5a3a', '#07271a'], pattern: drawBamboo, border: '#a4e08a', medal: '#0d3a25' },
    sakura: { colors: ['#ffc4dc', '#f48fb8'], pattern: drawSakura, border: '#c2185b', medal: '#a3154d' },
    ruby: { colors: ['#c4162a', '#4d0410'], pattern: drawSuits, border: GOLD, medal: '#5c0512' },
    night: { colors: ['#0a0828', '#3a2a8c'], pattern: drawNight, border: '#b9a8ff', medal: '#1a1450' },
    gold: { colors: ['#fff0b3', '#b57a14'], pattern: drawRays, border: '#7a5310', medal: '#3b2503' },
};

// 200 x 280, like the front of the cards
function drawCardBack(ctx, key) {
    const { colors, pattern, border, medal } = DESIGNS[key] ?? DESIGNS.classic;
    ctx.fillStyle = '#fffefa';
    roundRect(ctx, 0, 0, 200, 280, 16);
    ctx.fill();
    ctx.save();
    roundRect(ctx, 11, 11, 178, 258, 9);
    ctx.clip();
    const background = ctx.createLinearGradient(0, 0, 200, 280);
    colors.forEach((color, i) => background.addColorStop(i, color));
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 200, 280);
    pattern(ctx);
    ctx.restore();
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    roundRect(ctx, 11, 11, 178, 258, 9);
    ctx.stroke();
    fillCircle(ctx, 100, 140, 58, border);
    fillCircle(ctx, 100, 140, 53, medal);
    at(ctx, 100, 144, () => drawPanda(ctx), { scale: 0.86 });
}

module.exports = drawCardBack;
