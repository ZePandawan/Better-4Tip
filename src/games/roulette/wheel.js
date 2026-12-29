const { GOLD, at, drawFelt, drawPanda, drawText, fillCircle } = require("../drawing");
const { WHEEL, getColor } = require("./rules");

const COLORS = { red: '#c4162a', black: '#14161f', green: '#0d8a4f' };
const POCKET = Math.PI * 2 / WHEEL.length;
const BOTTOM = Math.PI / 2;

// Distances from the center of a wheel whose radius is 1
const TRACK = 0.915; // Where the ball rolls at first
const REST = 0.635; // Where it stops

function fillRing(ctx, outer, inner, from, to, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, outer, from, to);
    ctx.arc(0, 0, inner, to, from, true);
    ctx.fill();
}

function strokeCircle(ctx, radius, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
}

// The wooden part, which doesn't turn. Everything here is drawn around the origin, for a radius of 100
function drawBowl(ctx) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    fillCircle(ctx, 0, 0, 100, '#4a2510');
    ctx.restore();
    const wood = ctx.createRadialGradient(0, 0, 80, 0, 0, 100);
    wood.addColorStop(0, '#3a1c0b');
    wood.addColorStop(0.45, '#7a4520');
    wood.addColorStop(0.75, '#a3632f');
    wood.addColorStop(1, '#4a2510');
    fillCircle(ctx, 0, 0, 100, wood);
    strokeCircle(ctx, 99, GOLD, 1.4);
    strokeCircle(ctx, 86, GOLD, 1);
    // The diamonds that make the ball bounce
    for (let i = 0; i < 8; i++) {
        at(ctx, 0, 0, () => {
            ctx.fillStyle = '#f6dc9a';
            ctx.beginPath();
            ctx.moveTo(0, -96);
            ctx.lineTo(1.8, -92);
            ctx.lineTo(0, -88);
            ctx.lineTo(-1.8, -92);
            ctx.fill();
        }, { angle: (i + 0.5) * Math.PI / 4 });
    }
}

// The part that turns, with the first number of WHEEL on the right
function drawRotor(ctx) {
    WHEEL.forEach((number, i) => {
        const [from, to] = [(i - 0.5) * POCKET, (i + 0.5) * POCKET];
        const color = COLORS[getColor(number)];
        fillRing(ctx, 85, 70, from, to, color);
        fillRing(ctx, 70, 56, from, to, color);
        fillRing(ctx, 70, 56, from, to, 'rgba(0, 0, 0, 0.32)');
        at(ctx, 0, 0, () => {
            at(ctx, 77.5, 0, () => drawText(ctx, String(number), 0, 0, { font: '9.5px TableText', color: '#ffffff' }), { angle: -Math.PI / 2 });
        }, { angle: i * POCKET });
    });
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    WHEEL.forEach((_, i) => {
        const angle = (i + 0.5) * POCKET;
        ctx.moveTo(Math.cos(angle) * 56, Math.sin(angle) * 56);
        ctx.lineTo(Math.cos(angle) * 85, Math.sin(angle) * 85);
    });
    ctx.stroke();
    for (const radius of [85, 70, 56]) strokeCircle(ctx, radius, GOLD, 1);

    const cone = ctx.createRadialGradient(0, 0, 10, 0, 0, 56);
    cone.addColorStop(0, '#a3632f');
    cone.addColorStop(1, '#4a2510');
    fillCircle(ctx, 0, 0, 55.5, cone);
    // The handles
    for (let i = 0; i < 4; i++) {
        at(ctx, 0, 0, () => {
            ctx.fillStyle = GOLD;
            ctx.fillRect(-1.8, -44, 3.6, 44);
            fillCircle(ctx, 0, -44, 4.2, '#f6dc9a');
        }, { angle: i * Math.PI / 2 + Math.PI / 4 });
    }
    fillCircle(ctx, 0, 0, 27, GOLD);
    fillCircle(ctx, 0, 0, 25, '#001673');
}

const drawPandaHub = ctx => at(ctx, 0, 1, () => drawPanda(ctx), { scale: 0.4 });

function drawBall(ctx, angle, distance) {
    const [x, y] = [Math.cos(angle) * distance * 100, Math.sin(angle) * distance * 100];
    fillCircle(ctx, x + 0.8, y + 1.2, 4.1, 'rgba(0, 0, 0, 0.45)');
    fillCircle(ctx, x, y, 3.8, '#ffffff');
}

// Turned so that this number is at the bottom, where the ball stops
const getRestAngle = number => BOTTOM - WHEEL.indexOf(number) * POCKET;

// Draws the wheel stopped on this number, with the ball if `hasBall`
function drawWheel(ctx, x, y, radius, number, hasBall) {
    at(ctx, x, y, () => {
        drawBowl(ctx);
        at(ctx, 0, 0, () => drawRotor(ctx), { angle: getRestAngle(number) });
        drawPandaHub(ctx);
        if (hasBall) drawBall(ctx, BOTTOM, REST);
    }, { scale: radius / 100 });
}

module.exports = { BOTTOM, COLORS, POCKET, REST, TRACK, drawBall, drawBowl, drawPandaHub, drawRotor, drawWheel, getRestAngle };
