const formatMinutes = require("./formatMinutes");

// Such as "45 s", "4 min 12 s" or "1 h 05"
function formatSeconds(seconds) {
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes} min ${String(seconds % 60).padStart(2, '0')} s` : formatMinutes(minutes);
}

module.exports = formatSeconds;
