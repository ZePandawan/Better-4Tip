const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

const MAX_AUDIT_REASON = 512; // Discord's limit for the audit log

exports.data = new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Bannit un membre du serveur')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption(option => option
        .setName('membre')
        .setDescription("Le membre à bannir (ou l'ID d'une personne qui n'est plus sur le serveur)")
        .setRequired(true))
    .addStringOption(option => option
        .setName('raison')
        .setDescription('La raison du bannissement')
        .setMaxLength(1000) // An embed field holds 1024 characters
        .setRequired(true));

// Returns why the user can't be banned, or null if they can
// `member` is null when they are not on the server: Discord allows banning them anyway
async function getRefusal(interaction, user, member) {
    if (user.bot) return "Tu ne peux pas bannir un bot.";
    if (user.id === interaction.user.id) return "Tu ne peux pas te bannir toi-même.";

    const { ownerId } = interaction.guild;
    if (user.id === ownerId) return "Tu ne peux pas bannir le propriétaire du serveur.";
    if (member && interaction.user.id !== ownerId && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
        return "Tu ne peux pas bannir un membre dont le rôle est égal ou supérieur au tien.";
    }

    // What Discord itself would refuse
    if (!interaction.appPermissions.has(PermissionFlagsBits.BanMembers)) {
        return "Il me manque la permission « Bannir des membres ».";
    }
    if (member) {
        return member.manageable ? null : "Mon rôle doit être placé au-dessus de celui de ce membre pour que je puisse le bannir.";
    }

    // Discord accepts a second ban, which would be recorded twice
    // fetch() rejects when there is no ban; any other problem will show up on the ban itself
    const existingBan = await interaction.guild.bans.fetch(user.id).catch(() => null);
    return existingBan ? "Cette personne est déjà bannie du serveur." : null;
}

// Returns the private message, or null if the member can't receive it
async function notifyMember(guild, user, reason) {
    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setTitle('Bannissement')
        .setDescription(`Tu as été banni du serveur **${guild.name}**.`)
        .addFields({ name: 'Raison', value: reason })
        .setTimestamp();

    try {
        return await user.send({ embeds: [embed] });
    } catch (error) {
        writeLogs(`WARNING /ban (private message): ${error.stack || error}`);
        return null;
    }
}

exports.run = async (client, interaction) => {
    const user = interaction.options.getUser('membre');
    const member = interaction.options.getMember('membre');
    const reason = interaction.options.getString('raison');
    const { guild, guildId } = interaction;

    const refusal = await getRefusal(interaction, user, member);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    // The private message and the ban can exceed the 3 seconds Discord allows for a reply
    await interaction.deferReply();

    // Sent before the ban: the bot may not be able to write to someone who left the server
    const privateMessage = member ? await notifyMember(guild, user, reason) : null;

    try {
        await guild.bans.create(user, { reason: `${interaction.user.username} : ${reason}`.slice(0, MAX_AUDIT_REASON) });
    } catch (error) {
        writeLogs(`ERROR /ban (Discord): ${error.stack || error}`);
        // The member is still here, so the message announcing the ban is removed
        await privateMessage?.delete().catch(deleteError => {
            writeLogs(`ERROR /ban (private message): ${deleteError.stack || deleteError}`);
        });
        await interaction.editReply("Discord a refusé le bannissement. Le détail est dans les logs du bot.");
        return;
    }

    // Recorded after Discord accepted, so the history only holds real bans
    let saved = true;
    try {
        await prisma.infraction.create({
            data: {
                userId: user.id,
                moderatorId: interaction.user.id,
                type: 'BAN',
                reason,
                // An infraction needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
        });
    } catch (error) {
        saved = false;
        writeLogs(`ERROR /ban (database): ${error.stack || error}`);
    }

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Bannissement')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
            // The mention of someone who left can show as a bare ID, so the username is written too
            { name: 'Membre', value: `${user} (\`${user.username}\`)` },
            { name: 'Raison', value: reason },
        )
        .setFooter({ text: `Banni par ${interaction.user.username}` })
        .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    if (member && !privateMessage) {
        await interaction.followUp({
            content: "Le membre est bien banni, mais je n'ai pas pu lui envoyer la raison en message privé.",
            flags: MessageFlags.Ephemeral,
        });
    }
    if (!saved) {
        await interaction.followUp({
            content: "Le membre est bien banni, mais la sanction n'a pas pu être enregistrée. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
    }
};
