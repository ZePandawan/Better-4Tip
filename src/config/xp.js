// Experience earned on the server, separate from the currency. Change these numbers freely:
// the levels are computed from the XP, so a new curve applies to everyone at once
module.exports = {
    // A message gives a random amount between these two, then the next ones give nothing during the cooldown
    messageMin: 15,
    messageMax: 25,
    messageCooldown: 60 * 1000,
    // For each minute in a voice channel, with someone else and without being deafened
    voicePerMinute: 10,
    // XP to go from this level to the next one
    getLevelCost: level => 5 * level ** 2 + 50 * level + 100,
};
