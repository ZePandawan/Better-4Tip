const writeLogs = require("./writeLogs");

// The latest display asked for each message being edited, or null once it has started
const displays = new Map();

const isRefreshing = messageId => displays.has(messageId);

// Quick clicks don't wait for each other: while a message is being edited, only the latest request is kept,
// and shows everything played up to then. So the edits stay in order, and the last one is always complete
async function refresh(messageId, display) {
    const isRunning = displays.has(messageId);
    displays.set(messageId, display);
    if (isRunning) return;
    try {
        while (displays.get(messageId)) {
            const next = displays.get(messageId);
            displays.set(messageId, null);
            try {
                await next();
            } catch (error) {
                // A newer request is about to show the message anyway
                if (!displays.get(messageId)) throw error;
                writeLogs(`WARNING message ${messageId} not refreshed: ${error.stack || error}`);
            }
        }
    } finally {
        displays.delete(messageId);
    }
}

module.exports = { isRefreshing, refresh };
