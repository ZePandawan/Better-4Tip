const { createCanvas } = require("@napi-rs/canvas");
const { GOLD, INK, at, drawArcText, drawChip, drawFelt, drawPanda, drawPill, drawSuit, drawText, fillCircle, fillEllipse, roundRect } = require("../drawing");
const { getTotal, isBlackjack, isBust, isNatural } = require("./rules");

// Draws the table. The sizes are in pixels of a 1200 px wide image, which Discord shows at about half of that
const WIDTH = 1200;
const HEIGHT = 800;
const CARD_RATIO = 1.4;

const RESULTS = {
    blackjack: { label: 'BLACKJACK', color: '#e8b64c', text: '#2b1a00' },
    win: { label: 'GAGNÉ', color: '#35c46f', text: '#04210f' },
    push: { label: 'ÉGALITÉ', color: '#d5dae3', text: '#1b2230' },
    lose: { label: 'PERDU', color: '#d63a4a', text: '#ffffff' },
    bust: { label: 'DÉPASSÉ', color: '#d63a4a', text: '#ffffff' },
};

// Where the suit symbols go on the cards from 2 to 10, from 0 to 1 in the middle area
const [LEFT, MIDDLE, RIGHT] = [0, 0.5, 1];
const PIPS = {
    2: [[MIDDLE, 0], [MIDDLE, 1]],
    3: [[MIDDLE, 0], [MIDDLE, 0.5], [MIDDLE, 1]],
    4: [[LEFT, 0], [RIGHT, 0], [LEFT, 1], [RIGHT, 1]],
    5: [[LEFT, 0], [RIGHT, 0], [MIDDLE, 0.5], [LEFT, 1], [RIGHT, 1]],
    6: [[LEFT, 0], [RIGHT, 0], [LEFT, 0.5], [RIGHT, 0.5], [LEFT, 1], [RIGHT, 1]],
    7: [[LEFT, 0], [RIGHT, 0], [MIDDLE, 0.25], [LEFT, 0.5], [RIGHT, 0.5], [LEFT, 1], [RIGHT, 1]],
    8: [[LEFT, 0], [RIGHT, 0], [MIDDLE, 0.25], [LEFT, 0.5], [RIGHT, 0.5], [MIDDLE, 0.75], [LEFT, 1], [RIGHT, 1]],
    9: [[LEFT, 0], [RIGHT, 0], [LEFT, 1 / 3], [RIGHT, 1 / 3], [MIDDLE, 0.5], [LEFT, 2 / 3], [RIGHT, 2 / 3], [LEFT, 1], [RIGHT, 1]],
    T: [[LEFT, 0], [RIGHT, 0], [MIDDLE, 1 / 6], [LEFT, 1 / 3], [RIGHT, 1 / 3], [LEFT, 2 / 3], [RIGHT, 2 / 3], [MIDDLE, 5 / 6], [LEFT, 1], [RIGHT, 1]],
};

// The jack wears a beret, the queen a tiara and the king a crown
function drawHeadgear(ctx, rank, color) {
    ctx.strokeStyle = '#7a5310';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    if (rank === 'K') {
        ctx.moveTo(-31, -30);
        for (const [x, y] of [[-38, -66], [-18, -48], [0, -74], [18, -48], [38, -66], [31, -30]]) ctx.lineTo(x, y);
        ctx.quadraticCurveTo(0, -40, -31, -30);
        ctx.fill();
        ctx.stroke();
        for (const [x, y] of [[-38, -67], [0, -75], [38, -67]]) fillCircle(ctx, x, y, 5, color);
        fillCircle(ctx, 0, -46, 5, color);
    } else if (rank === 'Q') {
        ctx.moveTo(-30, -31);
        ctx.quadraticCurveTo(-28, -52, -15, -45);
        ctx.quadraticCurveTo(-10, -66, 0, -68);
        ctx.quadraticCurveTo(10, -66, 15, -45);
        ctx.quadraticCurveTo(28, -52, 30, -31);
        ctx.quadraticCurveTo(0, -42, -30, -31);
        ctx.fill();
        ctx.stroke();
        drawSuit(ctx, 'H', 0, -51, 15, color);
        // A bow
        for (const side of [-1, 1]) fillEllipse(ctx, side * 9, 44, 11, 7, color, side * -0.4);
        fillCircle(ctx, 0, 44, 5, GOLD);
    } else {
        fillEllipse(ctx, -2, -39, 38, 15, color, -0.12);
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.roundRect(-32, -36, 62, 8, 4);
        ctx.fill();
        // A feather
        ctx.beginPath();
        ctx.moveTo(20, -38);
        ctx.quadraticCurveTo(26, -72, 52, -74);
        ctx.quadraticCurveTo(50, -46, 20, -38);
        ctx.fill();
        ctx.stroke();
    }
}

// Upper half of a face card, drawn twice as on real cards
function drawFigure(ctx, rank, suit) {
    const color = INK[suit] === INK.H ? '#c4162a' : '#0022a8';
    // The robe
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-58, 90);
    ctx.quadraticCurveTo(-52, 32, 0, 30);
    ctx.quadraticCurveTo(52, 32, 58, 90);
    ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-15, 30);
    ctx.lineTo(0, 90);
    ctx.lineTo(15, 30);
    ctx.fill();
    drawPanda(ctx);
    drawHeadgear(ctx, rank, color);
}

// Every card is drawn 200 px wide, then resized
function drawCardFace(ctx, card) {
    const [rank, suit] = card;
    const color = INK[suit];
    const label = rank === 'T' ? '10' : rank;

    const paper = ctx.createLinearGradient(0, 0, 200, 280);
    paper.addColorStop(0, '#fffefa');
    paper.addColorStop(1, '#efeade');
    ctx.fillStyle = paper;
    roundRect(ctx, 0, 0, 200, 280, 16);
    ctx.fill();

    if (PIPS[rank]) {
        for (const [px, py] of PIPS[rank]) {
            const y = 48 + py * 184;
            at(ctx, 72 + px * 56, y, () => drawSuit(ctx, suit, 0, 0, 38), { angle: py > 0.5 ? Math.PI : 0 });
        }
    } else if (rank === 'A') {
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(100, 140, 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(100, 140, 46, 0, Math.PI * 2);
        ctx.stroke();
        drawSuit(ctx, suit, 100, 140, 66);
    } else {
        const frame = [47, 20, 106, 240, 8];
        ctx.fillStyle = '#fbf0d2';
        roundRect(ctx, ...frame);
        ctx.fill();
        for (const angle of [0, Math.PI]) {
            ctx.save();
            roundRect(ctx, ...frame);
            ctx.clip();
            at(ctx, 100, 140, () => {
                ctx.beginPath();
                ctx.rect(-53, -120, 106, 120);
                ctx.clip();
                at(ctx, 0, -46, () => drawFigure(ctx, rank, suit), { scale: 0.8 });
            }, { angle });
            ctx.restore();
        }
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(47, 140);
        ctx.lineTo(153, 140);
        ctx.stroke();
        roundRect(ctx, ...frame);
        ctx.stroke();
    }

    // The indexes, in two opposite corners. They stay visible when another card covers the rest
    for (const angle of [0, Math.PI]) {
        at(ctx, 100, 140, () => {
            const isWide = label.length > 1;
            at(ctx, -73, -108, () => drawText(ctx, label, 0, 0, { font: '54px TableCard', color }), { scale: isWide ? 0.8 : 1 });
            drawSuit(ctx, suit, -73, -62, 34);
        }, { angle });
    }
}

function drawCardBack(ctx) {
    ctx.fillStyle = '#fffefa';
    roundRect(ctx, 0, 0, 200, 280, 16);
    ctx.fill();
    ctx.save();
    roundRect(ctx, 11, 11, 178, 258, 9);
    ctx.clip();
    const blue = ctx.createLinearGradient(0, 0, 200, 280);
    blue.addColorStop(0, '#1b46e0');
    blue.addColorStop(1, '#001673');
    ctx.fillStyle = blue;
    ctx.fillRect(0, 0, 200, 280);
    ctx.strokeStyle = 'rgba(232, 182, 76, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = -280; i < 480; i += 22) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 280, 280);
        ctx.moveTo(i, 280);
        ctx.lineTo(i + 280, 0);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    roundRect(ctx, 11, 11, 178, 258, 9);
    ctx.stroke();
    fillCircle(ctx, 100, 140, 58, GOLD);
    fillCircle(ctx, 100, 140, 53, '#001673');
    at(ctx, 100, 144, () => drawPanda(ctx), { scale: 0.86 });
}

// Without a card, draws the back of one
function drawCard(ctx, card, x, y, width) {
    at(ctx, x, y, () => {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = -4;
        ctx.shadowOffsetY = 7;
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, 0, 0, 200, 280, 16);
        ctx.fill();
        ctx.restore();
        if (card) drawCardFace(ctx, card);
        else drawCardBack(ctx);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.lineWidth = 1.5;
        roundRect(ctx, 0, 0, 200, 280, 16);
        ctx.stroke();
    }, { scale: width / 200 });
}

// Centered on x. The cards overlap, and more when they would not fit
function drawCards(ctx, cards, x, y, cardWidth, maxWidth) {
    const step = cards.length > 1 ? Math.min(cardWidth * 0.8, (maxWidth - cardWidth) / (cards.length - 1)) : 0;
    const width = cardWidth + step * (cards.length - 1);
    cards.forEach((card, i) => drawCard(ctx, card, x - width / 2 + step * i, y, cardWidth));
    return width;
}

// The same for every game, so it is only drawn once
let background;
function getBackground() {
    if (background) return background;
    background = createCanvas(WIDTH, HEIGHT);
    const ctx = background.getContext('2d');
    drawFelt(ctx, WIDTH, HEIGHT);
    // The lines printed between the dealer and the member
    drawArcText(ctx, 'BLACKJACK PAIE 3 POUR 2', WIDTH / 2, -1010, 1370, '40px TableTitle', GOLD);
    drawArcText(ctx, "LE CROUPIER S'ARRÊTE À 17", WIDTH / 2, -1010, 1412, '22px TableTitle', 'rgba(255, 255, 255, 0.6)');
    return background;
}

function describeTotal(cards, isBlackjackHand) {
    if (isBlackjackHand) return 'BJ';
    const { total, isSoft } = getTotal(cards);
    return isSoft && total < 21 ? `${total - 10}/${total}` : String(total);
}

// `shown` is the number of dealer cards face up. The results are only drawn with `withResults`
function drawTable({ dealer, hands, active, phase, insurance }, { shown, withResults }) {
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(getBackground(), 0, 0);

    const visible = dealer.slice(0, shown);
    const dealerWidth = drawCards(ctx, shown === 1 ? [visible[0], null] : visible, WIDTH / 2, 62, 170, 700);
    drawText(ctx, 'CROUPIER', WIDTH / 2 - dealerWidth / 2 - 30, 150, { font: '28px TableTitle', color: GOLD, align: 'right' });
    drawPill(ctx, describeTotal(visible, shown === 2 && isBlackjack(visible)), WIDTH / 2 - dealerWidth / 2 - 72, 200, {
        size: 34, color: '#ffffff', background: isBust(visible) ? '#d63a4a' : 'rgba(0, 0, 0, 0.7)',
    });

    if (insurance > 0) {
        drawChip(ctx, insurance, 1050, 180, 44);
        drawText(ctx, 'ASSURANCE', 1050, 250, { font: '22px TableTitle', color: GOLD });
    }

    const isAlone = hands.length === 1;
    const slot = (WIDTH - 90) / hands.length;
    const cardWidth = [172, 160, 138, 118][hands.length - 1];
    const cardsY = (isAlone ? 715 : 680) - cardWidth * CARD_RATIO;
    hands.forEach((hand, i) => {
        const x = 45 + slot * (i + 0.5);
        const isActive = phase === 'playing' && i === active;
        const chipRadius = isAlone ? 56 : 38;

        if (!isAlone && isActive) {
            ctx.save();
            ctx.shadowColor = GOLD;
            ctx.shadowBlur = 26;
            ctx.strokeStyle = GOLD;
            ctx.lineWidth = 4;
            ctx.fillStyle = 'rgba(232, 182, 76, 0.13)';
            roundRect(ctx, x - slot / 2 + 6, 438, slot - 12, 326, 22);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        const width = drawCards(ctx, hand.cards, x, cardsY, cardWidth, isAlone ? 640 : slot - 36);
        const bottom = cardsY + cardWidth * CARD_RATIO;
        const total = describeTotal(hand.cards, isNatural(hand));
        const totalStyle = { size: isAlone ? 36 : 28, color: '#ffffff', background: isBust(hand.cards) ? '#d63a4a' : 'rgba(0, 0, 0, 0.78)', border: isActive ? GOLD : null };
        if (isAlone) {
            drawPill(ctx, total, x - width / 2 - 72, cardsY + 120, totalStyle);
            drawChip(ctx, hand.bet, x + width / 2 + 95, cardsY + 130, chipRadius);
        } else {
            drawPill(ctx, total, x - 42, bottom + 32, totalStyle);
            drawChip(ctx, hand.bet, x + 48, bottom + 38, chipRadius);
        }

        if (withResults && hand.result) {
            const { label, color, text } = RESULTS[hand.result];
            drawPill(ctx, label, x, isAlone ? bottom - 6 : bottom - 60, { size: [46, 38, 34, 28][hands.length - 1], color: text, background: color, border: '#ffffff' });
        }
    });

    return canvas.encode('webp', 90);
}

module.exports = drawTable;
