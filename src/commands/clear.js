const { SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const writeLogs = require("../utils/writeLogs");

const MAX_MESSAGES = 100; // Discord's limit for a bulk delete

exports.data = new SlashCommandBuilder()
    .setName('clear')
    .setDescription("Supprime les derniers messages d'un salon")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(option => option
        .setName('nombre')
        .setDescription(`Le nombre de messages à supprimer (${MAX_MESSAGES} maximum)`)
        .setMinValue(1)
        .setMaxValue(MAX_MESSAGES)
        .setRequired(true));

// Returns why the bot can't clear this channel, or null if it can
function getRefusal({ appPermissions }) {
    if (!appPermissions.has(PermissionFlagsBits.ViewChannel)) {
        return "Il me manque la permission « Voir le salon » ici.";
    }
    // Without it, Discord returns an empty history instead of an error
    if (!appPermissions.has(PermissionFlagsBits.ReadMessageHistory)) {
        return "Il me manque la permission « Voir les anciens messages » dans ce salon.";
    }
    if (!appPermissions.has(PermissionFlagsBits.ManageMessages)) {
        return "Il me manque la permission « Gérer les messages » dans ce salon.";
    }
    return null;
}

function buildReport(deleted, skipped) {
    const lines = [];
    if (deleted === 0) lines.push("Aucun message n'a été supprimé.");
    else if (deleted === 1) lines.push('1 message a été supprimé.');
    else lines.push(`${deleted} messages ont été supprimés.`);

    if (skipped > 0) {
        lines.push(`${skipped} ${skipped > 1 ? 'ont été laissés' : 'a été laissé'} : Discord refuse la suppression groupée des messages de plus de 14 jours et de certains messages système.`);
    }
    return lines.join('\n');
}

exports.run = async (client, interaction) => {
    const amount = interaction.options.getInteger('nombre');
    const { channel } = interaction;

    const refusal = getRefusal(interaction);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    // Ephemeral, so the reply is neither deleted with the messages nor left in the cleared channel
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let messages;
    let deletable;
    try {
        messages = await channel.messages.fetch({ limit: amount });
        // A single message Discord refuses would make the whole bulk delete fail
        deletable = messages.filter(message => message.bulkDeletable);
        await channel.bulkDelete(deletable);
    } catch (error) {
        writeLogs(`ERROR /clear: ${error.stack || error}`);
        await interaction.editReply("Discord a refusé la suppression. Le détail est dans les logs du bot.");
        return;
    }

    // Discord's audit log only names the bot, so the moderator is recorded here
    if (deletable.size > 0) {
        writeLogs(`/clear: ${interaction.user.username} deleted ${deletable.size} message(s) in #${channel.name} (${channel.id})`);
    }

    await interaction.editReply(buildReport(deletable.size, messages.size - deletable.size));
};
