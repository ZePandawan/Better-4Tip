// Such as "45 min" or "12 h 05"
function formatMinutes(minutes) {
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

module.exports = formatMinutes;
