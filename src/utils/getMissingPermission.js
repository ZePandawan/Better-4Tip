const { PermissionFlagsBits } = require("discord.js");

// The bot answers a command without these permissions, but needs them to post in the channel later.
// Returns what is missing in the channel of the command, or null if the bot can post there
function getMissingPermission({ appPermissions, channel }) {
    if (!appPermissions.has(PermissionFlagsBits.ViewChannel)) {
        return "Il me manque la permission « Voir le salon » ici.";
    }
    if (channel?.isThread()) {
        if (!appPermissions.has(PermissionFlagsBits.SendMessagesInThreads)) {
            return "Il me manque la permission « Envoyer des messages dans les fils » ici.";
        }
    } else if (!appPermissions.has(PermissionFlagsBits.SendMessages)) {
        return "Il me manque la permission « Envoyer des messages » dans ce salon.";
    }
    if (!appPermissions.has(PermissionFlagsBits.EmbedLinks)) {
        return "Il me manque la permission « Intégrer des liens » dans ce salon.";
    }
    return null;
}

module.exports = getMissingPermission;
