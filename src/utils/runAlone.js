const running = new Set();

// Runs the task and returns true, or returns false if one with the same key is already running
async function runAlone(key, task) {
    if (running.has(key)) return false;
    running.add(key);
    try {
        await task();
    } finally {
        running.delete(key);
    }
    return true;
}

module.exports = runAlone;
