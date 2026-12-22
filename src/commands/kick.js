const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const prisma = require("../services/database");
const writeLogs = require("../utils/writeLogs");

const MAX_AUDIT_REASON = 512; // Discord's limit for the audit log

exports.data = new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Expulse un membre du serveur')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption(option => option
        .setName('membre')
        .setDescription('Le membre à expulser')
        .setRequired(true))
    .addStringOption(option => option
        .setName('raison')
        .setDescription("La raison de l'expulsion")
        .setMaxLength(1000) // An embed field holds 1024 characters
        .setRequired(true));

// Returns why the member can't be kicked, or null if they can
function getRefusal(interaction, user, member) {
    if (!member) return "Cette personne n'est pas sur le serveur.";
    if (user.bot) return "Tu ne peux pas expulser un bot.";
    if (user.id === interaction.user.id) return "Tu ne peux pas t'expulser toi-même.";

    const { ownerId } = interaction.guild;
    if (user.id === ownerId) return "Tu ne peux pas expulser le propriétaire du serveur.";
    if (interaction.user.id !== ownerId && interaction.member.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
        return "Tu ne peux pas expulser un membre dont le rôle est égal ou supérieur au tien.";
    }

    // What Discord itself would refuse
    if (!interaction.appPermissions.has(PermissionFlagsBits.KickMembers)) {
        return "Il me manque la permission « Expulser des membres ».";
    }
    if (!member.manageable) return "Mon rôle doit être placé au-dessus de celui de ce membre pour que je puisse l'expulser.";
    return null;
}

// Returns the private message, or null if the member can't receive it
async function notifyMember(guild, user, reason) {
    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setTitle('Expulsion')
        .setDescription(`Tu as été expulsé du serveur **${guild.name}**.`)
        .addFields({ name: 'Raison', value: reason })
        .setTimestamp();

    try {
        return await user.send({ embeds: [embed] });
    } catch (error) {
        writeLogs(`WARNING /kick (private message): ${error.stack || error}`);
        return null;
    }
}

exports.run = async (client, interaction) => {
    const user = interaction.options.getUser('membre');
    const member = interaction.options.getMember('membre');
    const reason = interaction.options.getString('raison');
    const { guildId } = interaction;

    const refusal = getRefusal(interaction, user, member);
    if (refusal) {
        await interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });
        return;
    }

    // The private message and the kick can exceed the 3 seconds Discord allows for a reply
    await interaction.deferReply();

    // Sent before the kick: the bot may not be able to write to someone who left the server
    const privateMessage = await notifyMember(interaction.guild, user, reason);

    try {
        await member.kick(`${interaction.user.username} : ${reason}`.slice(0, MAX_AUDIT_REASON));
    } catch (error) {
        writeLogs(`ERROR /kick (Discord): ${error.stack || error}`);
        // The member is still here, so the message announcing the kick is removed
        await privateMessage?.delete().catch(deleteError => {
            writeLogs(`ERROR /kick (private message): ${deleteError.stack || deleteError}`);
        });
        await interaction.editReply("Discord a refusé l'expulsion. Le détail est dans les logs du bot.");
        return;
    }

    // Recorded after Discord accepted, so the history only holds real kicks
    let saved = true;
    try {
        await prisma.infraction.create({
            data: {
                userId: user.id,
                moderatorId: interaction.user.id,
                type: 'KICK',
                reason,
                // An infraction needs its Guild row, created here on the first one
                guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
            },
        });
    } catch (error) {
        saved = false;
        writeLogs(`ERROR /kick (database): ${error.stack || error}`);
    }

    const embed = new EmbedBuilder()
        .setColor("#0022a8")
        .setAuthor({ name: client.user.username, iconURL: client.user.displayAvatarURL()})
        .setTitle('Expulsion')
        .setThumbnail(user.displayAvatarURL())
        .addFields(
            // The mention of someone who left can show as a bare ID, so the username is written too
            { name: 'Membre', value: `${user} (\`${user.username}\`)` },
            { name: 'Raison', value: reason },
        )
        .setFooter({ text: `Expulsé par ${interaction.user.username}` })
        .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    if (!privateMessage) {
        await interaction.followUp({
            content: "Le membre est bien expulsé, mais je n'ai pas pu lui envoyer la raison en message privé.",
            flags: MessageFlags.Ephemeral,
        });
    }
    if (!saved) {
        await interaction.followUp({
            content: "Le membre est bien expulsé, mais la sanction n'a pas pu être enregistrée. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
    }
};
