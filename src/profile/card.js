const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { GOLD, at, drawPanda, drawPanel, drawText, fillCircle, fillEllipse, formatNumber, roundRect, verticalGradient, withShadow } = require("../games/drawing");
const formatMinutes = require("../utils/formatMinutes");

// Draws the profile. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that.
// The name of the member is in the message instead: the fonts don't have every alphabet, nor the emojis
const WIDTH = 1200;
const HEIGHT = 640;

const AVATAR = { x: 190, y: 204, radius: 108 };
const BAR = { x: 350, y: 236, width: 780, height: 48 };
const TILES = { x: 70, y: 362, gap: 24, height: 124 };
const SPLIT = { x: 70, y: 546, width: 1060, height: 22 };
const MESSAGE_COLOR = '#4d9bff';
const VOICE_COLOR = '#3ddc78';
const LABEL_COLOR = '#b9c7bf';

function drawBamboo(ctx, x, width, lean) {
    at(ctx, x, 0, () => {
        for (let y = -40; y < HEIGHT + 80; y += 118) {
            const stem = ctx.createLinearGradient(0, 0, width, 0);
            stem.addColorStop(0, '#123f2c');
            stem.addColorStop(0.4, '#1f6545');
            stem.addColorStop(1, '#0d3022');
            ctx.fillStyle = stem;
            roundRect(ctx, 0, y, width, 114, 7);
            ctx.fill();
            fillEllipse(ctx, width + 26, y + 6, 32, 7, '#1a5a3d', -0.5);
            fillEllipse(ctx, width + 22, y + 26, 27, 6, '#154b33', 0.35);
        }
    }, { angle: lean });
}

function drawBackground(ctx) {
    ctx.fillStyle = verticalGradient(ctx, 0, HEIGHT, ['#0f2f24', '#071a14']);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (const [x, width, lean] of [[36, 30, 0.04], [390, 20, -0.03], [905, 24, 0.05], [1085, 34, -0.02]]) drawBamboo(ctx, x, width, lean);
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 5;
    roundRect(ctx, 18, 18, WIDTH - 36, HEIGHT - 36, 40);
    ctx.stroke();
}

async function drawAvatar(ctx, avatar) {
    const { x, y, radius } = AVATAR;
    // The panda looks over the picture
    if (avatar) at(ctx, x, y - radius - 22, () => drawPanda(ctx), { scale: 0.95 });
    withShadow(ctx, () => fillCircle(ctx, x, y, radius + 8, GOLD));
    fillCircle(ctx, x, y, radius, '#134a35');
    if (!avatar) {
        at(ctx, x, y + 4, () => drawPanda(ctx), { scale: 1.7 });
        return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(await loadImage(avatar), x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
}

function drawProgress(ctx, { level, current, needed }) {
    const { x, y, width, height } = BAR;
    drawText(ctx, 'NIVEAU', x, 152, { font: '40px TableTitle', color: GOLD, align: 'left' });
    const labelWidth = ctx.measureText('NIVEAU').width;
    drawText(ctx, formatNumber(level), x + labelWidth + 22, 142, { font: '96px TableText', color: '#ffffff', align: 'left' });
    drawText(ctx, `${formatNumber(current)} / ${formatNumber(needed)} XP`, x + width, 200, { font: '28px TableText', color: '#ffffff', align: 'right' });

    drawPanel(ctx, x, y, width, height, height / 2, '#04110c', 3);
    if (current === 0) return;
    ctx.save();
    roundRect(ctx, x + 5, y + 5, width - 10, height - 10, height / 2 - 5);
    ctx.clip();
    ctx.fillStyle = verticalGradient(ctx, y, y + height, ['#ffe08a', '#e8b64c', '#b27a18']);
    // A rounded end, even at the very beginning of the level
    roundRect(ctx, x + 5, y + 5, Math.max((width - 10) * current / needed, height - 10), height - 10, height / 2 - 5);
    ctx.fill();
    ctx.restore();
}

function drawTiles(ctx, { rank, xp, messages, voiceMinutes }) {
    const tiles = [
        ['RANG', rank ? `#${formatNumber(rank)}` : '-', GOLD],
        ['XP TOTAL', formatNumber(xp), '#ffffff'],
        ['MESSAGES', formatNumber(messages), MESSAGE_COLOR],
        ['EN VOCAL', formatMinutes(voiceMinutes), VOICE_COLOR],
    ];
    const { x, y, gap, height } = TILES;
    const width = (WIDTH - x * 2 - gap * (tiles.length - 1)) / tiles.length;
    tiles.forEach(([label, value, color], i) => {
        const left = x + i * (width + gap);
        drawPanel(ctx, left, y, width, height, 22, 'rgba(4, 17, 12, 0.82)', 2);
        drawText(ctx, label, left + width / 2, y + 32, { font: '21px TableTitle', color: LABEL_COLOR });
        ctx.font = '42px TableText';
        const size = Math.min(42, 42 * (width - 30) / ctx.measureText(value).width);
        drawText(ctx, value, left + width / 2, y + 80, { font: `${size}px TableText`, color });
    });
}

// Where the XP comes from
function drawSplit(ctx, { xp, messageXp, voiceXp }) {
    const { x, y, width, height } = SPLIT;
    const label = { font: '20px TableText' };
    drawText(ctx, `Messages : ${formatNumber(messageXp)} XP`, x, y - 24, { ...label, color: MESSAGE_COLOR, align: 'left' });
    drawText(ctx, `Vocal : ${formatNumber(voiceXp)} XP`, x + width, y - 24, { ...label, color: VOICE_COLOR, align: 'right' });
    ctx.save();
    roundRect(ctx, x, y, width, height, height / 2);
    ctx.clip();
    ctx.fillStyle = '#04110c';
    ctx.fillRect(x, y, width, height);
    if (xp > 0) {
        const messageWidth = width * messageXp / xp;
        ctx.fillStyle = MESSAGE_COLOR;
        ctx.fillRect(x, y, messageWidth, height);
        ctx.fillStyle = VOICE_COLOR;
        ctx.fillRect(x + messageWidth, y, width - messageWidth, height);
    }
    ctx.restore();
}

// `avatar` is the file of the picture, or null to draw a panda. `rank` is null for a member without one
async function drawProfile(profile) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    drawBackground(ctx);
    await drawAvatar(ctx, profile.avatar);
    drawProgress(ctx, profile);
    drawTiles(ctx, profile);
    drawSplit(ctx, profile);
    return canvas.encode('webp', 90);
}

module.exports = drawProfile;
