const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, StringSelectMenuBuilder, TextDisplayBuilder, escapeMarkdown } = require("discord.js");
const currency = require("../config/currency");
const getPreview = require("./preview");

const SECTIONS = {
    roles: { label: 'Rôles', emoji: '🎭', placeholder: 'Choisir un rôle', text: 'Des rôles choisis par le staff.' },
    colors: { label: 'Couleurs', emoji: '🎨', placeholder: 'Choisir une couleur', text: "La couleur de ton pseudo. Tu peux en posséder plusieurs, mais n'en porter qu'une à la fois." },
    backs: { label: 'Dos de cartes', emoji: '🎴', placeholder: 'Choisir un dos de cartes', text: 'Le dos des cartes à tes tables de blackjack, dès ta prochaine partie.' },
};

const button = (customId, label, style) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const row = (...components) => new ActionRowBuilder().addComponents(components);

function describeState({ price, isOwned, isUsed }) {
    if (isUsed) return 'utilisé ✅';
    if (isOwned) return price === 0 ? 'gratuit' : 'possédé';
    return currency.format(price);
}

function buildActions(section, { item, price, isOwned, isUsed }, balance) {
    if (isUsed && section !== 'backs' && isOwned) return row(button(`boutique:remove:${item}`, 'Retirer', ButtonStyle.Secondary));
    if (isUsed) return row(button(`boutique:used:${item}`, 'Déjà utilisé', ButtonStyle.Secondary).setDisabled(true));
    if (isOwned) return row(button(`boutique:use:${item}`, 'Utiliser', ButtonStyle.Success));
    // The price is in the button, so nobody pays another one than what they saw
    return row(button(`boutique:buy:${item}:${price}`, `Acheter (${currency.format(price)})`, ButtonStyle.Success).setDisabled(balance < price));
}

// `selected` is the item chosen in the menu, and `notice` what has just happened
async function buildMessage(shop, section, { selected = null, notice = null } = {}) {
    const { placeholder, text } = SECTIONS[section];
    const items = shop[section];
    const image = await getPreview(section);

    const container = new ContainerBuilder()
        .setAccentColor(0xe8b64c)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## 🛍️ Boutique\nTon solde : **${currency.format(shop.balance)}**`))
        .addActionRowComponents(row(...Object.entries(SECTIONS).map(([key, { label, emoji }]) => (
            button(`boutique:open:${key}`, label, key === section ? ButtonStyle.Primary : ButtonStyle.Secondary).setEmoji(emoji)
        ))));
    if (image) {
        container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://boutique-${section}.webp`)
            .setDescription(`Aperçu : ${items.map(({ name }) => name).join(', ')}`)));
    }

    const lines = items.map(entry => `**${escapeMarkdown(entry.name)}** · ${describeState(entry)}`);
    if (items.length === 0) lines.push("Aucun rôle n'est en vente pour l'instant. Le staff peut en ajouter avec `/boutique-gestion vendre`.");
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent([text, '', ...lines].join('\n')));

    if (items.length > 0) {
        container.addActionRowComponents(row(new StringSelectMenuBuilder()
            .setCustomId(`boutique:select:${section}`)
            .setPlaceholder(placeholder)
            .addOptions(items.map(entry => ({
                label: entry.name,
                value: entry.item,
                description: describeState(entry),
                default: entry.item === selected,
            })))));
    }
    const entry = items.find(({ item }) => item === selected);
    if (entry) container.addActionRowComponents(buildActions(section, entry, shop.balance));
    if (notice) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(notice));

    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: image ? [new AttachmentBuilder(image, { name: `boutique-${section}.webp` })] : [],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

module.exports = { SECTIONS, buildMessage };
