const { PermissionFlagsBits, PermissionsBitField } = require("discord.js");

// The only permissions that a sold role may add. Anything else, even added later by Discord, is refused
const { ViewChannel, SendMessages, SendMessagesInThreads, CreatePublicThreads, CreatePrivateThreads, EmbedLinks, AttachFiles, AddReactions, UseExternalEmojis, UseExternalStickers, ReadMessageHistory, SendVoiceMessages, SendPolls, Connect, Speak, Stream, UseVAD, UseSoundboard, UseExternalSounds, UseApplicationCommands, UseEmbeddedActivities, ChangeNickname, RequestToSpeak } = PermissionFlagsBits;
const HARMLESS = [ViewChannel, SendMessages, SendMessagesInThreads, CreatePublicThreads, CreatePrivateThreads, EmbedLinks, AttachFiles, AddReactions, UseExternalEmojis, UseExternalStickers, ReadMessageHistory, SendVoiceMessages, SendPolls, Connect, Speak, Stream, UseVAD, UseSoundboard, UseExternalSounds, UseApplicationCommands, UseEmbeddedActivities, ChangeNickname, RequestToSpeak];

// Whether the role gives more than what everyone already has, on the server or in one channel
function isSensitive(role) {
    const { guild } = role;
    const allowed = new PermissionsBitField([HARMLESS, guild.roles.everyone.permissions]);
    const overwrites = guild.channels.cache.map(channel => channel.permissionOverwrites?.cache.get(role.id)?.allow).filter(Boolean);
    return [role.permissions, ...overwrites].some(permissions => (permissions.bitfield & ~allowed.bitfield) !== 0n);
}

// Returns why the bot can't sell or give this role, or null if it can
function getRoleRefusal(role) {
    const { guild } = role;
    if (role.id === guild.id) return 'Le rôle @everyone ne peut pas être vendu.';
    if (role.managed) return `${role} est géré par Discord ou par une application : il ne peut pas être vendu.`;
    if (isSensitive(role)) return `${role} donne des permissions sensibles (modération ou gestion, sur le serveur ou dans un salon) : il ne peut pas être vendu.`;
    if (!guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) return 'Il me manque la permission « Gérer les rôles ».';
    if (!role.editable) return `Je ne peux pas donner ${role} : mon rôle doit être placé au-dessus du sien dans les paramètres du serveur.`;
    return null;
}

module.exports = getRoleRefusal;
