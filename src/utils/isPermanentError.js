const { DiscordAPIError } = require("discord.js");

// Deleted channel, missing permission...: trying again would fail the same way
function isPermanentError(error) {
    return error instanceof DiscordAPIError && [400, 403, 404].includes(error.status);
}

module.exports = isPermanentError;
