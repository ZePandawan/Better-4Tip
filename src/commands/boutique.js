const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const currency = require("../config/currency");
const { describeUnlocked } = require("../services/achievements");
const { ShopError, buyItem, findItem, readShop, stopUsingItem, useItem } = require("../services/shop");
const { SECTIONS, buildMessage } = require("../shop/message");
const writeLogs = require("../utils/writeLogs");

exports.data = new SlashCommandBuilder()
    .setName('boutique')
    .setDescription(`Dépense tes ${currency.plural} : rôles, couleurs de pseudo et dos de cartes`)
    .setContexts(InteractionContextType.Guild);

const ERROR_MESSAGE = 'Une erreur est survenue. Le détail est dans les logs du bot.';

exports.run = async (client, interaction) => {
    // Only the member sees their shop
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const shop = await readShop(interaction.member);
        await interaction.editReply(await buildMessage(shop, shop.roles.length > 0 ? 'roles' : 'colors'));
    } catch (error) {
        writeLogs(`ERROR /boutique: ${error.stack || error}`);
        await interaction.editReply({ content: ERROR_MESSAGE });
    }
};

const getSection = item => ({ role: 'roles', color: 'colors', back: 'backs' })[item.split('-')[0]];

// Does what the button says. Returns the member with their new roles, and what to tell them
async function act(action, member, item, price) {
    if (action === 'remove') return { member: await stopUsingItem(member, item), notice: "C'est retiré. Tu peux le remettre quand tu veux, gratuitement." };

    const entry = findItem(await readShop(member), item);
    if (action === 'use' && entry?.isOwned) return { member: await useItem(member, item), notice: "C'est fait ✅" };
    if (!entry || entry.price !== price) throw new ShopError("Cet article vient de changer de prix ou n'est plus en vente.");
    const { member: updated, unlocked } = await buyItem(member, entry);
    return { member: updated, notice: ['Achat réussi, tu le portes déjà 🎉', describeUnlocked(unlocked)].filter(Boolean).join('\n') };
}

// Buttons and menu of the shop
exports.runComponent = async (client, interaction) => {
    const [, action, target, price] = interaction.customId.split(':');
    // Creating a role can take longer than the 3 seconds Discord gives to answer
    await interaction.deferUpdate();

    let { member } = interaction;
    let notice = null;
    try {
        const selected = action === 'select' ? interaction.values[0] : action === 'open' ? null : target;
        if (['buy', 'use', 'remove'].includes(action)) {
            try {
                ({ member, notice } = await act(action, member, target, Number(price)));
            } catch (error) {
                if (!(error instanceof ShopError)) throw error;
                notice = `⚠️ ${error.message}`;
            }
        }
        const section = SECTIONS[target] ? target : getSection(target);
        await interaction.editReply(await buildMessage(await readShop(member), section, { selected, notice }));
    } catch (error) {
        writeLogs(`ERROR /boutique: ${error.stack || error}`);
        await interaction.followUp({ content: ERROR_MESSAGE, flags: MessageFlags.Ephemeral });
    }
};
