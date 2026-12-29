const { isMainThread, parentPort, Worker } = require("node:worker_threads");
const { createCanvas, GifDisposal, GifEncoder } = require("@napi-rs/canvas");
const { HEIGHT, NO_REEL, WIDTH, paintMachine } = require("./machine");
const { getRow } = require("./rules");

// The animation. A smaller image keeps the file light, and Discord shows it at about this size
const SCALE = 0.5;
const FRAME_DELAY = 60; // GIF delays are multiples of 10 ms
const START = 4; // Frame when the reels start, while the lever goes down
const LANDINGS = [20, 28, 36]; // Frame when each reel stops
const SUSPENSE = 14; // The last reel takes longer when the first two match
const TURNS = [15, 21, 28]; // Symbols that go by on each reel
const REBOUND = [-0.13, -0.05]; // Just after the landing, in symbols
const LEVER = [0, 0.35, 0.75, 1, 1, 0.7, 0.35, 0.1];

function getTimeline(stops) {
    const [first, second] = getRow(stops);
    const isTense = first === second;
    const landings = isTense ? [LANDINGS[0], LANDINGS[1], LANDINGS[2] + SUSPENSE] : LANDINGS;
    return { landings, isTense, frames: landings[2] + REBOUND.length + 2 };
}

// The reels turn downwards, so the position goes down until it reaches the stop
function getPosition(frame, stop, landing, turns) {
    if (frame >= landing) return stop + (REBOUND[frame - landing] ?? 0);
    const left = 1 - Math.max(0, frame - START) / (landing - START);
    return stop + turns * left ** 1.6;
}

// The GIF plays once and ends on the result
function encodeSpin({ stops, jackpot, bet, payout }) {
    const { landings, isTense, frames } = getTimeline(stops);
    const [width, height] = [WIDTH * SCALE, HEIGHT * SCALE];
    const ctx = createCanvas(width, height).getContext('2d');
    const encoder = new GifEncoder(width, height, { repeat: 1, quality: 10 });
    let previous;
    for (let i = 0; i < frames; i++) {
        const isLast = i === frames - 1;
        const reels = stops.map((stop, reel) => {
            const position = getPosition(i, stop, landings[reel], TURNS[reel]);
            const blur = i === 0 || i >= landings[reel] ? 0 : getPosition(i - 1, stop, landings[reel], TURNS[reel]) - position;
            return { position, blur };
        });
        paintMachine(ctx, SCALE, {
            reels,
            jackpot,
            bet,
            stops: isLast ? stops : null,
            payout,
            pull: LEVER[i] ?? 0,
            phase: Math.floor(i / 4),
            waitingReel: isTense && i >= landings[1] && i < landings[2] ? 2 : NO_REEL,
        });

        const pixels = new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
        // The pixels that stay the same are left transparent, which makes the file much lighter
        const changed = i <= 1 ? pixels : pixels.map((pixel, j) => (pixel === previous[j] ? 0 : pixel));
        previous = pixels;
        encoder.addFrame(new Uint8Array(changed.buffer), width, height, { delay: isLast ? 60000 : FRAME_DELAY, disposal: GifDisposal.Keep });
    }
    return { gif: encoder.finish(), duration: frames * FRAME_DELAY };
}

// Drawing a GIF takes a while, so it runs in another thread: the bot keeps answering meanwhile.
// The thread stays open and draws the spins one by one, which is faster than starting a new one each time
let worker;
let lastId = 0;
const pending = new Map();

function failPending(failed, error) {
    if (worker === failed) worker = null; // The next spin starts a new one
    for (const [id, { owner, reject }] of pending) {
        if (owner !== failed) continue;
        pending.delete(id);
        reject(error);
    }
}

function getWorker() {
    if (worker) return worker;
    const created = new Worker(__filename);
    created.on('message', ({ id, gif, duration }) => {
        pending.get(id)?.resolve({ gif: Buffer.from(gif), duration });
        pending.delete(id);
    });
    created.on('error', error => failPending(created, error));
    created.on('exit', code => failPending(created, new Error(`The drawing of the reels stopped (code ${code})`)));
    worker = created;
    return created;
}

// Returns the GIF and how long it plays, in milliseconds
function drawSpin(spin) {
    return new Promise((resolve, reject) => {
        const owner = getWorker();
        const id = ++lastId;
        pending.set(id, { owner, resolve, reject });
        owner.postMessage({ id, spin });
    });
}

if (!isMainThread) parentPort.on('message', ({ id, spin }) => parentPort.postMessage({ id, ...encodeSpin(spin) }));

module.exports = { drawSpin };
