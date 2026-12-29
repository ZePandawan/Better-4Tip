const { PermissionFlagsBits } = require("discord.js");
const currency = require("../config/currency");
const { CARD_BACKS, COLORS } = require("../config/shop");
const prisma = require("./database");
const { unlockAchievements } = require("./achievements");
const { getWallet, moveMoney } = require("./wallet");
const findLoan = require("../utils/findLoan");
const getRoleRefusal = require("../utils/getRoleRefusal");
const writeLogs = require("../utils/writeLogs");

const MAX_ROLES = 25; // Discord's limit for a menu
const REASON = 'Boutique';

// An error whose message is meant for the member
class ShopError extends Error {}

function assertGivable(role) {
    const refusal = getRoleRefusal(role);
    if (refusal) throw new ShopError(refusal);
}

// ---- Roles put on sale by the staff ----

// Returns whether the role was added, or false when the shop is full. A role already on sale changes price
function sellRole(guild, roleId, price) {
    return prisma.$transaction(async tx => {
        const rows = await tx.shopRole.findMany({ where: { guildId: guild.id } });
        const deleted = rows.filter(row => !guild.roles.cache.has(row.roleId)).map(row => row.roleId);
        if (!rows.some(row => row.roleId === roleId) && rows.length - deleted.length >= MAX_ROLES) return false;
        await tx.shopRole.deleteMany({ where: { roleId: { in: deleted } } });
        await tx.shopRole.upsert({
            where: { roleId },
            create: { roleId, price, guild: { connectOrCreate: { where: { id: guild.id }, create: { id: guild.id } } } },
            update: { price },
        });
        return true;
    });
}

// Returns whether the role was on sale. The members who bought it keep it
async function withdrawRole(guildId, roleId) {
    const { count } = await prisma.$transaction(tx => tx.shopRole.deleteMany({ where: { guildId, roleId } }));
    return count > 0;
}

// ---- What the member sees ----

// Everything on sale by section, with what this member owns and uses
async function readShop(member) {
    const { guild, id: userId } = member;
    const guildId = guild.id;
    const { wallet, purchases, shopRoles, colorRoles } = await prisma.$transaction(async tx => ({
        wallet: await getWallet(tx, guildId, userId),
        purchases: await tx.purchase.findMany({ where: { guildId, userId } }),
        shopRoles: await tx.shopRole.findMany({ where: { guildId }, orderBy: [{ price: 'asc' }, { roleId: 'asc' }] }),
        colorRoles: await tx.colorRole.findMany({ where: { guildId } }),
    }));
    const owned = new Set(purchases.map(({ item }) => item));
    const cardBack = wallet.cardBack ?? CARD_BACKS[0].key;
    const getColorRole = key => colorRoles.find(({ color }) => color === key)?.roleId;

    return {
        balance: wallet.balance,
        roles: shopRoles.filter(({ roleId }) => guild.roles.cache.has(roleId)).map(({ roleId, price }) => ({
            item: `role-${roleId}`,
            name: guild.roles.cache.get(roleId).name,
            price,
            isOwned: owned.has(`role-${roleId}`),
            isUsed: member.roles.cache.has(roleId),
        })),
        colors: COLORS.map(({ key, name, price }) => ({
            item: `color-${key}`,
            name,
            price,
            isOwned: owned.has(`color-${key}`),
            isUsed: member.roles.cache.has(getColorRole(key)),
        })),
        backs: CARD_BACKS.map(({ key, name, price }) => ({
            item: `back-${key}`,
            name,
            price,
            isOwned: price === 0 || owned.has(`back-${key}`),
            isUsed: key === cardBack,
        })),
    };
}

const findItem = (shop, item) => [...shop.roles, ...shop.colors, ...shop.backs].find(entry => entry.item === item);

// ---- Giving and removing the items ----

// Splits "role-123" into its type and its key
function parseItem(item) {
    const separator = item.indexOf('-');
    return [item.slice(0, separator), item.slice(separator + 1)];
}

const pendingColorRoles = new Map();

async function createColorRole(guild, color) {
    const { name, hex } = COLORS.find(({ key }) => key === color);
    // Without permissions: by default, Discord would copy the ones of @everyone
    const role = await guild.roles.create({ name: `Couleur ${name}`, colors: { primaryColor: hex }, permissions: [], reason: REASON });
    await prisma.$transaction(tx => tx.colorRole.upsert({
        where: { guildId_color: { guildId: guild.id, color } },
        create: { guildId: guild.id, color, roleId: role.id },
        update: { roleId: role.id },
    }));
    try {
        // Discord shows the color of the highest role, so it goes right below the one of the bot
        await role.setPosition(guild.members.me.roles.highest.position - 1, { reason: REASON });
    } catch (error) {
        writeLogs(`WARNING shop: color role ${role.id} not moved: ${error.stack || error}`);
    }
    return role;
}

// One role per color for the whole server, created on first use or if someone deleted it
async function getColorRole(guild, color) {
    const row = await prisma.$transaction(tx => tx.colorRole.findUnique({ where: { guildId_color: { guildId: guild.id, color } } }));
    const role = guild.roles.cache.get(row?.roleId);
    if (role) return role;

    // Two members buying the same color together share the same new role
    const key = `${guild.id}:${color}`;
    if (!pendingColorRoles.has(key)) {
        pendingColorRoles.set(key, createColorRole(guild, color).finally(() => pendingColorRoles.delete(key)));
    }
    return pendingColorRoles.get(key);
}

const setCardBack = (guildId, userId, cardBack) => prisma.$transaction(tx => tx.wallet.update({
    where: { guildId_userId: { guildId, userId } },
    data: { cardBack },
}));

// Each function below returns the member with their new roles, since the cache is only updated later

async function useColor(member, color) {
    const { guild } = member;
    if (!guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new ShopError('Il me manque la permission « Gérer les rôles ».');
    const role = await getColorRole(guild, color);
    assertGivable(role);
    let updated = await member.roles.add(role, REASON);

    // One color at a time
    const others = await prisma.$transaction(tx => tx.colorRole.findMany({ where: { guildId: guild.id, color: { not: color } } }));
    for (const { roleId } of others) {
        if (!updated.roles.cache.has(roleId)) continue;
        try {
            updated = await updated.roles.remove(roleId, REASON);
        } catch (error) {
            // The new color is already given, so this must not cancel its sale
            writeLogs(`WARNING shop: color role ${roleId} not removed from ${member.id}: ${error.stack || error}`);
        }
    }
    return updated;
}

async function useItem(member, item) {
    const [type, key] = parseItem(item);
    if (type === 'back') {
        await setCardBack(member.guild.id, member.id, key);
        return member;
    }
    if (type === 'color') return useColor(member, key);
    const role = member.guild.roles.cache.get(key);
    if (!role) throw new ShopError("Ce rôle n'existe plus.");
    assertGivable(role);
    return member.roles.add(role, REASON);
}

// Only for roles and colors: a card back is replaced by another one
async function stopUsingItem(member, item) {
    const [type, key] = parseItem(item);
    const { guild } = member;
    const roleId = type === 'role'
        ? key
        : (await prisma.$transaction(tx => tx.colorRole.findUnique({ where: { guildId_color: { guildId: guild.id, color: key } } })))?.roleId;
    const role = guild.roles.cache.get(roleId);
    if (!role) return member;
    if (!role.editable) throw new ShopError(`Je ne peux pas retirer ${role} : il me faut la permission « Gérer les rôles » et un rôle placé au-dessus du sien.`);
    return member.roles.remove(role, REASON);
}

// ---- Buying ----

// The price and the possession are read again with the balance, so two quick clicks never pay twice
function pay(guildId, userId, { item, price }) {
    return prisma.$transaction(async tx => {
        const [type, key] = parseItem(item);
        const { balance } = await getWallet(tx, guildId, userId);
        if (await tx.purchase.findUnique({ where: { guildId_userId_item: { guildId, userId, item } } })) {
            throw new ShopError('Tu possèdes déjà cet article.');
        }
        if (type === 'role') {
            const row = await tx.shopRole.findUnique({ where: { roleId: key } });
            if (row?.price !== price) throw new ShopError("Ce rôle vient de changer de prix ou n'est plus en vente.");
        }
        const loan = await findLoan(tx, guildId, userId);
        if (loan && loan.dueAt <= new Date()) {
            throw new ShopError(`Ton prêt est en retard : rembourse d'abord **${currency.format(loan.remaining)}** à la banque avec \`/banque rembourser\`.`);
        }
        if (balance < price) throw new ShopError(`Tu n'as pas assez : ton solde est de **${currency.format(balance)}**.`);
        await tx.purchase.create({ data: { guildId, userId, item, price } });
        await moveMoney(tx, guildId, userId, -price);
    });
}

function refund(guildId, userId, { item, price }) {
    return prisma.$transaction(async tx => {
        await tx.purchase.delete({ where: { guildId_userId_item: { guildId, userId, item } } });
        await moveMoney(tx, guildId, userId, price);
    });
}

// Takes the money, then gives the item, and pays back if Discord refuses it. If the bot stops in between,
// the member owns the item and can put it on for free. Returns the member and the new achievements
async function buyItem(member, entry) {
    const { guild, id: userId } = member;
    const guildId = guild.id;
    const [type, key] = parseItem(entry.item);
    // Known refusals, before taking the money
    if (type === 'role') {
        if (member.roles.cache.has(key)) throw new ShopError('Tu as déjà ce rôle.');
        assertGivable(guild.roles.cache.get(key));
    }

    await pay(guildId, userId, entry);
    let updated;
    try {
        updated = await useItem(member, entry.item);
    } catch (error) {
        await refund(guildId, userId, entry);
        if (error instanceof ShopError) throw new ShopError(`${error.message} Tu n'as rien payé.`);
        writeLogs(`ERROR shop: ${entry.item} not given to ${userId}, refunded: ${error.stack || error}`);
        throw new ShopError("Discord a refusé de te donner cet article. Tu n'as rien payé.");
    }
    writeLogs(`Shop: ${member.user.username} bought ${entry.item} for ${entry.price} on ${guild.name} (${guildId})`);
    return { member: updated, unlocked: await prisma.$transaction(tx => unlockAchievements(tx, guildId, userId)) };
}

module.exports = { MAX_ROLES, ShopError, buyItem, findItem, readShop, sellRole, stopUsingItem, useItem, withdrawRole };
