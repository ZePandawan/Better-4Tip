const { createCanvas } = require("@napi-rs/canvas");
const { GOLD, at, drawFelt, drawGlow, drawPanda, drawPill, drawText, fillCircle, fillEllipse, formatNumber, roundRect, verticalGradient, withShadow } = require("../drawing");
const { drawSymbol } = require("../slots/symbols");
const { BOXES, CARDS, TO_FIND, count, getPrize, getWinningSymbol } = require("./rules");

// Draws the cards. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that
const WIDTH = 1200;
const HEIGHT = 800;
const CARD = { x: 62, y: 48, width: 1076, height: 704, notch: 11 };
const GRID = { x: 104, y: 200, width: 188, height: 154, gap: 14, columns: 3 };
const GRID_HEIGHT = GRID.height * 3 + GRID.gap * 2;
const PRIZES = { x: 736, y: GRID.y, width: 360, top: 62 };
const PRIZE_ROW = (GRID_HEIGHT - PRIZES.top - 6) / 6;

const THEMES = {
    bamboo: { paper: ['#2f9e57', '#0f6b3a', '#07452a'], panel: 'rgba(2, 38, 20, 0.62)', coating: ['#eef2f5', '#a9b3bd', '#d5dce2', '#8d98a3'], ink: '#5d6873', confetti: ['#8fdc6a', '#ffd86b', '#ffffff'] },
    lantern: { paper: ['#e2374a', '#a80f26', '#650817'], panel: 'rgba(58, 3, 12, 0.62)', coating: ['#eef2f5', '#a9b3bd', '#d5dce2', '#8d98a3'], ink: '#5d6873', confetti: ['#ff9d5c', '#ffd86b', '#ffffff'] },
    gold: { paper: ['#3a3f58', '#1a1d2e', '#0b0d17'], panel: 'rgba(0, 0, 0, 0.5)', coating: ['#ffeeb0', '#d99f2b', '#f7d673', '#b87c16'], ink: '#80540c', confetti: ['#ffd86b', '#e8b64c', '#ffffff'] },
};

const getBoxPosition = box => ({
    x: GRID.x + (box % GRID.columns) * (GRID.width + GRID.gap),
    y: GRID.y + Math.floor(box / GRID.columns) * (GRID.height + GRID.gap),
});

// The same numbers for the same seed, so a box keeps its scratches from one image to the next
function createRandom(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
}

// The outline of the card, with the notches of a card torn from its roll on the left and right
function traceCard(ctx) {
    const { x, y, width, height, notch } = CARD;
    const notches = 16;
    const step = height / notches;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    for (let i = 0; i < notches; i++) ctx.arc(x + width, y + (i + 0.5) * step, notch, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + width, y + height);
    ctx.lineTo(x, y + height);
    for (let i = notches - 1; i >= 0; i--) ctx.arc(x, y + (i + 0.5) * step, notch, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
}

function drawPaw(ctx, x, y, size, color, angle = 0) {
    at(ctx, x, y, () => {
        fillEllipse(ctx, 0, 14, 24, 19, color);
        for (const [toeX, toeY] of [[-27, -9], [-10, -23], [10, -23], [27, -9]]) fillEllipse(ctx, toeX, toeY, 8, 10.5, color);
    }, { scale: size / 70, angle });
}

function drawPaper(ctx, { paper }) {
    const { x, y, width, height } = CARD;
    withShadow(ctx, () => {
        traceCard(ctx);
        ctx.fillStyle = paper[1];
        ctx.fill();
    });
    ctx.save();
    traceCard(ctx);
    ctx.clip();
    ctx.fillStyle = verticalGradient(ctx, y, y + height, paper);
    ctx.fillRect(x, y, width, height);
    // Rays of light behind the panda
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.moveTo(170, 122);
        ctx.arc(170, 122, 1300, i * Math.PI / 12, (i + 0.5) * Math.PI / 12);
        ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    roundRect(ctx, x + 22, y + 16, width - 44, height - 32, 22);
    ctx.stroke();
}

function drawHeader(ctx, { name, price, prizes }, { paper }) {
    withShadow(ctx, () => fillCircle(ctx, 170, 126, 58, GOLD));
    fillCircle(ctx, 170, 126, 53, paper[2]);
    at(ctx, 170, 131, () => drawPanda(ctx), { scale: 0.86 });
    const title = verticalGradient(ctx, 82, 136, ['#fff6d2', '#f3c65a']);
    drawText(ctx, name.toUpperCase(), 250, 110, { font: '58px TableTitle', color: title, align: 'left' });
    drawText(ctx, `TROUVE ${TO_FIND} SYMBOLES IDENTIQUES`, 252, 160, { font: '21px TableText', color: '#ffffff', align: 'left' });
    drawText(ctx, "JUSQU'À", 1076, 92, { font: '18px TableText', color: '#ffffff', align: 'right' });
    drawText(ctx, formatNumber(price * prizes[0].multiplier), 1076, 132, { font: '54px TableText', color: '#ffcf4a', align: 'right' });
}

function drawPrizes(ctx, kind, { panel }) {
    const { x, y, width, top } = PRIZES;
    roundRect(ctx, x, y, width, GRID_HEIGHT, 20);
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.stroke();
    drawText(ctx, 'GAINS', x + width / 2, y + 34, { font: '30px TableTitle', color: GOLD });
    CARDS[kind].prizes.forEach(({ symbol }, i) => {
        const middle = y + top + (i + 0.5) * PRIZE_ROW;
        ctx.fillStyle = 'rgba(232, 182, 76, 0.3)';
        ctx.fillRect(x + 20, y + top + i * PRIZE_ROW, width - 40, 1.5);
        drawSymbol(ctx, symbol, x + 52, middle, 54);
        drawText(ctx, formatNumber(getPrize(kind, symbol)), x + width - 24, middle, { font: '32px TableText', color: '#ffffff', align: 'right' });
    });
}

// The metallic layer to scratch
function createCoating({ coating, ink }) {
    const canvas = createCanvas(GRID.width, GRID.height);
    const ctx = canvas.getContext('2d');
    const metal = ctx.createLinearGradient(0, 0, GRID.width, GRID.height);
    coating.forEach((color, i) => metal.addColorStop(i / (coating.length - 1), color));
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, GRID.width, GRID.height);
    ctx.globalAlpha = 0.16;
    for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 5; column++) drawPaw(ctx, 14 + column * 44 - (row % 2) * 20, 20 + row * 40, 22, ink, 0.35);
    }
    ctx.globalAlpha = 1;
    return canvas;
}

// Drawn once by kind of card: everything that doesn't depend on the boxes
const layers = new Map();
function getLayers(kind) {
    if (layers.has(kind)) return layers.get(kind);
    const theme = THEMES[kind];
    const background = createCanvas(WIDTH, HEIGHT);
    const ctx = background.getContext('2d');
    drawFelt(ctx, WIDTH, HEIGHT);
    drawPaper(ctx, theme);
    drawHeader(ctx, CARDS[kind], theme);
    drawPrizes(ctx, kind, theme);
    const created = { background, coating: createCoating(theme) };
    layers.set(kind, created);
    return created;
}

function clipBox(ctx, x, y) {
    roundRect(ctx, x, y, GRID.width, GRID.height, 16);
    ctx.clip();
}

function drawCoveredBox(ctx, kind, box) {
    const { x, y } = getBoxPosition(box);
    ctx.save();
    clipBox(ctx, x, y);
    ctx.drawImage(getLayers(kind).coating, x, y);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 3;
    roundRect(ctx, x + 1.5, y + 1.5, GRID.width - 3, GRID.height - 3, 15);
    ctx.stroke();
    // The number of the button that scratches this box
    drawText(ctx, String(box + 1), x + GRID.width / 2, y + GRID.height / 2 + 3, { font: '66px TableText', color: THEMES[kind].ink });
}

// What is left of the coating once a coin went over the box in zigzags
function createScraps(kind, random) {
    const { width, height } = GRID;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(getLayers(kind).coating, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const strokes = 9;
    for (const lineWidth of [22, 13]) {
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        for (let i = 0; i <= strokes; i++) {
            const side = i % 2 === 0 ? 0.04 + random() * 0.1 : 0.86 + random() * 0.1;
            ctx.lineTo(side * width, (0.1 + 0.8 * i / strokes + (random() - 0.5) * 0.05) * height);
        }
        ctx.stroke();
    }
    // The middle is always clean, so the symbol stays readable
    fillEllipse(ctx, width / 2, height / 2, width * 0.37, height * 0.45, '#000000');
    return canvas;
}

function drawScratchedBox(ctx, id, kind, box, symbol) {
    const { x, y } = getBoxPosition(box);
    const { width, height } = GRID;
    ctx.save();
    clipBox(ctx, x, y);
    ctx.fillStyle = verticalGradient(ctx, y, y + height, ['#fffdf4', '#f1e6c9']);
    ctx.fillRect(x, y, width, height);
    ctx.drawImage(createScraps(kind, createRandom(id * BOXES + box)), x, y);
    ctx.restore();
    drawSymbol(ctx, symbol, x + width / 2, y + 62, 86);
    drawText(ctx, formatNumber(getPrize(kind, symbol)), x + width / 2, y + height - 24, { font: '25px TableText', color: '#3b2608' });
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, width, height, 16);
    ctx.stroke();
}

// The crumbs of coating around the last box scratched
function drawCrumbs(ctx, id, kind, box) {
    const { x, y } = getBoxPosition(box);
    const random = createRandom(id * BOXES + box + 1);
    const { coating } = THEMES[kind];
    for (let i = 0; i < 46; i++) {
        const spread = random();
        const crumbX = x + random() * GRID.width;
        const crumbY = y + GRID.height - 12 + spread * 34;
        fillEllipse(ctx, crumbX, crumbY, 1.5 + random() * 4, 1 + random() * 2, coating[Math.floor(random() * coating.length)], random() * Math.PI);
    }
}

function drawConfetti(ctx, id, { confetti }) {
    const random = createRandom(id);
    for (let i = 0; i < 130; i++) {
        const [x, y] = [30 + random() * (WIDTH - 60), 30 + random() * (HEIGHT - 60)];
        const { width, height } = GRID;
        const isOnBox = [...Array(BOXES).keys()].map(getBoxPosition).some(box => x > box.x - 8 && x < box.x + width + 8 && y > box.y - 8 && y < box.y + height + 8);
        const isOnPrizes = x > PRIZES.x - 8 && y > PRIZES.y - 8 && x < PRIZES.x + PRIZES.width + 8 && y < PRIZES.y + GRID_HEIGHT;
        const isOnTitle = y > 70 && y < 190 && x > 100 && x < 1090;
        if (isOnBox || isOnPrizes || isOnTitle) continue;
        at(ctx, x, y, () => {
            ctx.fillStyle = confetti[i % confetti.length];
            ctx.fillRect(-7, -4, 14, 8);
        }, { angle: random() * Math.PI });
    }
}

// How many of each symbol are visible, next to its prize
function drawProgress(ctx, kind, boxes) {
    const { x, y, top } = PRIZES;
    CARDS[kind].prizes.forEach(({ symbol }, i) => {
        const found = count(boxes, symbol);
        for (let j = 0; j < TO_FIND; j++) {
            const [dotX, dotY] = [x + 108 + j * 25, y + top + (i + 0.5) * PRIZE_ROW];
            fillCircle(ctx, dotX, dotY, 9, 'rgba(255, 255, 255, 0.2)');
            if (j < found) fillCircle(ctx, dotX, dotY, 9, found >= TO_FIND ? '#7dff9b' : '#ffcf4a');
        }
    });
}

function drawResult(ctx, id, kind, boxes, payout) {
    const winner = getWinningSymbol(boxes);
    boxes.forEach((symbol, box) => {
        const { x, y } = getBoxPosition(box);
        if (symbol === winner) {
            drawGlow(ctx, x, y, GRID.width, GRID.height, 16);
            return;
        }
        ctx.fillStyle = 'rgba(12, 8, 4, 0.5)';
        roundRect(ctx, x, y, GRID.width, GRID.height, 16);
        ctx.fill();
    });
    if (winner) {
        const row = CARDS[kind].prizes.findIndex(({ symbol }) => symbol === winner);
        drawGlow(ctx, PRIZES.x + 9, PRIZES.y + PRIZES.top + row * PRIZE_ROW + 4, PRIZES.width - 18, PRIZE_ROW - 6, 12);
    }
    const isRefund = payout === CARDS[kind].price;
    if (payout > 0 && !isRefund) drawConfetti(ctx, id, THEMES[kind]);
    const [label, background, color] = !winner ? ['PERDU', '#d63a4a', '#ffffff']
        : isRefund ? ['REMBOURSÉ', '#d5dae3', '#1b2230']
        : [`GAGNÉ ${formatNumber(payout)}`, '#35c46f', '#04210f'];
    drawPill(ctx, label, WIDTH / 2, CARD.y + CARD.height - 6, { size: 44, color, background, border: '#ffffff' });
}

// `boxes` has null for those still covered: their symbol never gets here. `last` is the box just scratched, if any.
// `payout` is null until the card is finished
function drawCard({ id, kind, boxes, last, payout }) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(getLayers(kind).background, 0, 0);
    drawText(ctx, `N° ${String(id).padStart(6, '0')}`, 1092, 712, { font: '18px TableText', color: 'rgba(255, 255, 255, 0.6)', align: 'right' });
    boxes.forEach((symbol, box) => {
        if (symbol) drawScratchedBox(ctx, id, kind, box, symbol);
        else drawCoveredBox(ctx, kind, box);
    });
    if (last !== null) drawCrumbs(ctx, id, kind, last);
    drawProgress(ctx, kind, boxes);
    if (payout !== null) drawResult(ctx, id, kind, boxes, payout);
    return canvas.encode('webp', 90);
}

module.exports = drawCard;
