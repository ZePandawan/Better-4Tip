const { isMainThread, parentPort, Worker, workerData } = require("node:worker_threads");
const { createCanvas, GifDisposal, GifEncoder } = require("@napi-rs/canvas");
const { GOLD, at, drawFelt, drawText, fillCircle } = require("../drawing");
const { WHEEL, getColor } = require("./rules");
const { COLORS, POCKET, REST, TRACK, drawBall, drawBowl, drawPandaHub, drawRotor, getRestAngle } = require("./wheel");

// The animation. A smaller image keeps the file light, and Discord shows it at about this size
const WIDTH = 600;
const HEIGHT = 400;
const RADIUS = 180;
const FRAME_DELAY = 70; // GIF delays are multiples of 10 ms
const FRAMES = 90;
const LANDING = 69; // Frame when the ball is in its pocket
const SPIN_DURATION = FRAMES * FRAME_DELAY;

// The wheel slows down until the last frame, and the ball turns the other way until it falls into its pocket
function getPositions(frame, result) {
    const left = 1 - frame / (FRAMES - 1);
    const wheelAngle = getRestAngle(result) - 5 * left ** 2;

    const fall = Math.min(1, frame / LANDING);
    const ballAngle = wheelAngle + WHEEL.indexOf(result) * POCKET - 20 * (1 - fall) ** 1.7;
    let distance = TRACK;
    if (fall > 0.6) {
        // Falls, then bounces twice, lower each time
        const step = (fall - 0.6) / 0.4;
        const height = step < 0.4 ? 1 - (step / 0.4) ** 2
            : step < 0.75 ? 0.45 * Math.sin((step - 0.4) / 0.35 * Math.PI)
                : 0.15 * Math.sin((step - 0.75) / 0.25 * Math.PI);
        distance = REST + (TRACK - REST) * height;
    }
    return { wheelAngle, ballAngle, distance };
}

function drawResultBadge(ctx, result) {
    fillCircle(ctx, 0, 0, 40, GOLD);
    fillCircle(ctx, 0, 0, 37, COLORS[getColor(result)]);
    drawText(ctx, String(result), 0, 2, { font: '44px TableCard', color: '#ffffff' });
}

// The GIF plays once and ends on the result
function encodeSpin(result) {
    const scale = RADIUS / 100;
    const [x, y] = [WIDTH / 2, HEIGHT / 2];

    const still = createCanvas(WIDTH, HEIGHT);
    const stillCtx = still.getContext('2d');
    stillCtx.scale(0.5, 0.5);
    drawFelt(stillCtx, WIDTH * 2, HEIGHT * 2);
    stillCtx.scale(2, 2);
    at(stillCtx, x, y, () => drawBowl(stillCtx), { scale });

    const rotor = createCanvas(RADIUS * 4, RADIUS * 4);
    const rotorCtx = rotor.getContext('2d');
    at(rotorCtx, RADIUS * 2, RADIUS * 2, () => drawRotor(rotorCtx), { scale: scale * 2 });

    const frame = createCanvas(WIDTH, HEIGHT);
    const ctx = frame.getContext('2d');
    const encoder = new GifEncoder(WIDTH, HEIGHT, { repeat: 1, quality: 10 });
    // After the first frame, only the inside of the bowl changes
    const inside = Math.ceil(RADIUS * 0.97);
    let previous;
    for (let i = 0; i < FRAMES; i++) {
        const { wheelAngle, ballAngle, distance } = getPositions(i, result);
        const isLast = i === FRAMES - 1;
        ctx.drawImage(still, 0, 0);
        at(ctx, x, y, () => ctx.drawImage(rotor, -RADIUS, -RADIUS, RADIUS * 2, RADIUS * 2), { angle: wheelAngle });
        at(ctx, x, y, () => {
            drawPandaHub(ctx);
            drawBall(ctx, ballAngle, distance);
            if (isLast) drawResultBadge(ctx, result);
        }, { scale });

        const [left, top, width, height] = i === 0 ? [0, 0, WIDTH, HEIGHT] : [x - inside, y - inside, inside * 2, inside * 2];
        const { buffer } = ctx.getImageData(left, top, width, height).data;
        const pixels = new Uint32Array(buffer);
        // The pixels that stay the same are left transparent, which makes the file much lighter
        const changed = i <= 1 ? pixels : pixels.map((pixel, j) => (pixel === previous[j] ? 0 : pixel));
        previous = pixels;
        encoder.addFrame(new Uint8Array(changed.buffer), width, height, { left, top, delay: isLast ? 60000 : FRAME_DELAY, disposal: GifDisposal.Keep });
    }
    return encoder.finish();
}

// Drawing the GIF takes a few seconds, so it runs in another thread: the bot keeps answering meanwhile
function drawSpin(result) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(__filename, { workerData: { spinResult: result } });
        worker.once('message', gif => resolve(Buffer.from(gif)));
        worker.once('error', reject);
        worker.once('exit', code => reject(new Error(`The drawing of the wheel stopped (code ${code})`)));
    });
}

if (!isMainThread && workerData?.spinResult !== undefined) parentPort.postMessage(encodeSpin(workerData.spinResult));

module.exports = { SPIN_DURATION, drawSpin };
