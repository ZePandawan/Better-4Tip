const { SlashCommandBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits } = require("discord.js");
const currency = require("../config/currency");
const prisma = require("../services/database");
const { MAX_ROLES, sellRole, withdrawRole } = require("../services/shop");
const getRoleRefusal = require("../utils/getRoleRefusal");
const writeLogs = require("../utils/writeLogs");

const MAX_PRICE = 1000000;

exports.data = new SlashCommandBuilder()
    .setName('boutique-gestion')
    .setDescription('Choisit les rôles en vente dans la boutique')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(subcommand => subcommand
        .setName('vendre')
        .setDescription('Met un rôle en vente, ou change son prix')
        .addRoleOption(option => option
            .setName('role')
            .setDescription('Le rôle à vendre, sans permission sensible')
            .setRequired(true))
        .addIntegerOption(option => option
            .setName('prix')
            .setDescription(`Le prix en ${currency.plural}`)
            .setMinValue(1)
            .setMaxValue(MAX_PRICE)
            .setRequired(true)))
    .addSubcommand(subcommand => subcommand
        .setName('retirer')
        .setDescription("Retire un rôle de la vente (les membres qui l'ont acheté le gardent)")
        .addRoleOption(option => option
            .setName('role')
            .setDescription('Le rôle à retirer')
            .setRequired(true)));

// Returns why this role can't be put on sale, or null if it can
async function getRefusal({ guild, member, options }) {
    const role = options.getRole('role');
    const refusal = getRoleRefusal(role);
    if (refusal) return refusal;
    // As in the server settings, the staff only handles the roles below their own
    if (guild.ownerId !== member.id && member.roles.highest.comparePositionTo(role) <= 0) {
        return `Tu ne peux vendre que des rôles placés sous le tien : ${role} est trop haut.`;
    }
    const settings = await prisma.$transaction(tx => tx.guild.findUnique({ where: { id: guild.id } }));
    if (settings?.staffRoleId === role.id) return `${role} est le rôle du staff : il ne peut pas être vendu.`;
    if (await prisma.$transaction(tx => tx.colorRole.findFirst({ where: { roleId: role.id } }))) {
        return `${role} est déjà en vente dans les couleurs.`;
    }
    return null;
}

exports.run = async (client, interaction) => {
    const { guild, guildId, options, user } = interaction;
    const role = options.getRole('role');
    let content;
    try {
        if (options.getSubcommand() === 'retirer') {
            const isWithdrawn = await withdrawRole(guildId, role.id);
            content = isWithdrawn ? `${role} n'est plus en vente. Les membres qui l'ont acheté le gardent.` : `${role} n'est pas en vente.`;
            if (isWithdrawn) writeLogs(`/boutique-gestion: ${user.username} withdrew ${role.name} (${role.id}) on ${guild.name} (${guildId})`);
        } else {
            const price = options.getInteger('prix');
            content = await getRefusal(interaction);
            if (!content) {
                const isSold = await sellRole(guild, role.id, price);
                content = isSold
                    ? `${role} est en vente pour **${currency.format(price)}** dans \`/boutique\`.`
                    : `La boutique est pleine : ${MAX_ROLES} rôles au maximum. Retires-en un d'abord.`;
                if (isSold) writeLogs(`/boutique-gestion: ${user.username} sells ${role.name} (${role.id}) for ${price} on ${guild.name} (${guildId})`);
            }
        }
    } catch (error) {
        writeLogs(`ERROR /boutique-gestion: ${error.stack || error}`);
        content = "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.";
    }
    await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
};
