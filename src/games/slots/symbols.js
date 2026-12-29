const { at, drawPanda, fillCircle, fillEllipse, roundRect } = require("../drawing");

// The symbols of the reels, each centered on the origin in a square of about 100

function outline(ctx, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
}

function drawSeven(ctx) {
    ctx.beginPath();
    ctx.moveTo(-36, -44);
    ctx.lineTo(38, -44);
    ctx.lineTo(38, -26);
    ctx.quadraticCurveTo(8, 4, 4, 45);
    ctx.lineTo(-22, 45);
    ctx.quadraticCurveTo(-18, 6, 10, -20);
    ctx.lineTo(-20, -20);
    ctx.quadraticCurveTo(-26, -19, -27, -9);
    ctx.lineTo(-36, -9);
    ctx.closePath();
    outline(ctx, '#7a0614', 12);
    outline(ctx, '#ffd86b', 7);
    const red = ctx.createLinearGradient(0, -44, 0, 45);
    red.addColorStop(0, '#ff4a55');
    red.addColorStop(1, '#b50d22');
    ctx.fillStyle = red;
    ctx.fill();
}

function drawLantern(ctx) {
    ctx.fillStyle = '#c98d1f';
    ctx.fillRect(-1.5, -50, 3, 12);
    ctx.fillRect(-1.5, 34, 3, 8);
    ctx.fillStyle = '#d6203a';
    for (const x of [-5, -1, 3]) ctx.fillRect(x, 40, 2, 11);
    const paper = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
    paper.addColorStop(0, '#ffb03b');
    paper.addColorStop(0.45, '#f0402f');
    paper.addColorStop(1, '#a80f1e');
    fillEllipse(ctx, 0, 0, 42, 33, paper);
    ctx.strokeStyle = 'rgba(110, 5, 18, 0.55)';
    ctx.lineWidth = 2;
    for (const width of [14, 29]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, width, 33, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.fillStyle = '#ffd86b';
    for (const y of [-39, 30]) {
        roundRect(ctx, -19, y, 38, 9, 3);
        ctx.fill();
        outline(ctx, '#a86f10', 1.5);
    }
}

// An old coin with a square hole
function drawCoin(ctx) {
    fillCircle(ctx, 0, 0, 43, '#8f5d0c');
    const gold = ctx.createLinearGradient(-30, -35, 30, 35);
    gold.addColorStop(0, '#fff0b0');
    gold.addColorStop(0.45, '#f0b93a');
    gold.addColorStop(1, '#c07f12');
    fillCircle(ctx, 0, 0, 40, gold);
    ctx.beginPath();
    ctx.arc(0, 0, 33, 0, Math.PI * 2);
    outline(ctx, '#a86f10', 2.5);
    // A paw print on each side of the hole
    for (let i = 0; i < 4; i++) {
        at(ctx, 0, 0, () => {
            fillEllipse(ctx, 0, -20.5, 4.8, 3.8, '#9a640d');
            for (const x of [-5.2, 0, 5.2]) fillCircle(ctx, x, x === 0 ? -28 : -26.5, 2, '#9a640d');
        }, { angle: i * Math.PI / 2 });
    }
    ctx.fillStyle = '#5b3605';
    ctx.fillRect(-11, -11, 22, 22);
    ctx.fillStyle = '#fbf4e2';
    ctx.fillRect(-8, -8, 16, 16);
}

function drawStalk(ctx, x, top, bottom, width) {
    const green = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
    green.addColorStop(0, '#2e9a45');
    green.addColorStop(0.35, '#8fdc6a');
    green.addColorStop(1, '#176b30');
    const segment = (bottom - top) / 3;
    for (let i = 0; i < 3; i++) {
        ctx.fillStyle = green;
        roundRect(ctx, x - width / 2, top + i * segment, width, segment - 2, 4);
        ctx.fill();
        outline(ctx, '#0e4a20', 1.8);
    }
}

function drawLeaf(ctx, x, y, length, angle) {
    at(ctx, x, y, () => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(length * 0.4, -length * 0.3, length, 0);
        ctx.quadraticCurveTo(length * 0.4, length * 0.2, 0, 0);
        ctx.fillStyle = '#35b04f';
        ctx.fill();
        outline(ctx, '#0e4a20', 1.6);
    }, { angle });
}

function drawBamboo(ctx) {
    drawStalk(ctx, -19, -34, 46, 15);
    drawStalk(ctx, 19, -28, 46, 15);
    drawStalk(ctx, 0, -48, 46, 18);
    drawLeaf(ctx, 9, -20, 36, -0.5);
    drawLeaf(ctx, 9, -18, 32, 0.25);
    drawLeaf(ctx, -9, -6, 36, Math.PI + 0.5);
    drawLeaf(ctx, -9, -4, 32, Math.PI - 0.25);
}

function drawSakura(ctx) {
    for (let i = 0; i < 5; i++) {
        at(ctx, 0, 2, () => {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-30, -16, -22, -44, -8, -47);
            ctx.lineTo(0, -39); // The notch of the petal
            ctx.lineTo(8, -47);
            ctx.bezierCurveTo(22, -44, 30, -16, 0, 0);
            const pink = ctx.createRadialGradient(0, 0, 4, 0, 0, 48);
            pink.addColorStop(0, '#f0609a');
            pink.addColorStop(0.5, '#ffa9cb');
            pink.addColorStop(1, '#ffd3e4');
            ctx.fillStyle = pink;
            ctx.fill();
            outline(ctx, '#d94f88', 2);
        }, { angle: i * Math.PI * 2 / 5 });
    }
    for (let i = 0; i < 5; i++) {
        const angle = (i + 0.5) * Math.PI * 2 / 5;
        fillCircle(ctx, Math.sin(angle) * 13, 2 - Math.cos(angle) * 13, 2.6, '#ffe07a');
    }
    fillCircle(ctx, 0, 2, 6, '#ffd34d');
}

const DRAWINGS = { panda: drawPanda, seven: drawSeven, lantern: drawLantern, coin: drawCoin, bamboo: drawBamboo, sakura: drawSakura };

// Centered on x and y, in a square of this size
const drawSymbol = (ctx, symbol, x, y, size) => at(ctx, x, y, () => DRAWINGS[symbol](ctx), { scale: size / 100 });

module.exports = { drawSymbol };
