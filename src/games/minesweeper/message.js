const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, StringSelectMenuBuilder, TextDisplayBuilder } = require("discord.js");
const currency = require("../../config/currency");
const { describeUnlocked } = require("../../services/achievements");
const formatSeconds = require("../../utils/formatSeconds");
const drawBoard = require("./board");
const { COVERED, DAILY_MAX_REWARD, FLAGGED, LEVELS, ZONE, count, countZones, getCellName, getChordTargets, getColumnName, getZone, look } = require("./rules");

const COLORS = { playing: 0xe8b64c, won: 0x35c46f, lost: 0xd63a4a, abandoned: 0xd5dae3 };
const NUMBERS = ['▪️', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣'];

// Discord accepts 40 components in a message, counting each row, button and text. A game in progress uses 39 of them,
// 30 for the grid alone: that is why the zones are 5 by 5, and why all the text is in one block

function buildCellButton({ id, isFlagging }, grid, cell) {
    const content = look(grid, cell);
    const build = (action, emoji, style) => new ButtonBuilder()
        .setCustomId(`demineur:${action}:${id}:${cell}`)
        .setEmoji(emoji)
        .setStyle(style);
    if (content === 'covered') return isFlagging ? build('flag', '🟩', ButtonStyle.Danger) : build('open', '🟩', ButtonStyle.Secondary);
    // While digging, the flags protect their cell
    if (content === 'flag') return build('unflag', '🚩', isFlagging ? ButtonStyle.Danger : ButtonStyle.Secondary).setDisabled(!isFlagging);
    const canChord = getChordTargets(grid, cell).length > 0;
    return build('chord', NUMBERS[content], canChord ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(!canChord);
}

function buildZoneMenu({ id, zone }, grid) {
    const options = Array.from({ length: countZones(grid) }, (_, index) => {
        const { left, top, cells } = getZone(grid, index);
        const covered = cells.filter(cell => grid.cells[cell] === COVERED).length;
        return {
            label: `Zone ${getCellName(grid, cells[0])} à ${getCellName(grid, cells.at(-1))}`,
            description: `Colonnes ${getColumnName(left)} à ${getColumnName(left + ZONE - 1)}, lignes ${top + 1} à ${top + ZONE} · ${covered === 0 ? 'rien à creuser' : `${covered} case${covered > 1 ? 's' : ''} couverte${covered > 1 ? 's' : ''}`}`,
            value: String(index),
            default: index === zone,
        };
    });
    return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`demineur:zone:${id}`).addOptions(options));
}

function buildPlayingRows(game, grid, isQuitting) {
    const { id, zone, isFlagging } = game;
    const { cells } = getZone(grid, zone);
    const rows = [];
    for (let i = 0; i < cells.length; i += ZONE) {
        rows.push(new ActionRowBuilder().addComponents(cells.slice(i, i + ZONE).map(cell => buildCellButton(game, grid, cell))));
    }
    if (countZones(grid) > 1) rows.push(buildZoneMenu(game, grid));
    rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`demineur:mode:${id}:${isFlagging ? 'dig' : 'flag'}`)
            .setEmoji(isFlagging ? '⛏️' : '🚩')
            .setLabel(isFlagging ? 'Creuser' : 'Poser des drapeaux')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`demineur:write:${id}`)
            .setEmoji('⌨️')
            .setLabel('Écrire des coups')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`demineur:${isQuitting ? 'abandon' : 'quit'}:${id}`)
            .setLabel(isQuitting ? "Confirmer l'abandon" : 'Abandonner')
            .setStyle(isQuitting ? ButtonStyle.Danger : ButtonStyle.Secondary),
    ));
    return rows;
}

const buildNewRow = ({ userId, level: current }) => new ActionRowBuilder().addComponents(Object.entries(LEVELS).map(([level, { name, emoji }]) => new ButtonBuilder()
    .setCustomId(`demineur:new:${userId}:${level}`)
    .setEmoji(emoji)
    .setLabel(name)
    .setStyle(level === current ? ButtonStyle.Primary : ButtonStyle.Secondary)));

function describePlaying({ level, isFlagging }, grid, { balance, reward, bestTime }) {
    const title = !grid.mines && !isFlagging ? 'Creuse où tu veux : la première case est toujours sûre'
        : isFlagging ? '🚩 Tu poses des drapeaux'
        : '⛏️ Tu creuses';
    return [
        `**${title}**`,
        `Gain : **${currency.format(reward)}** · Mines : **${grid.mineCount}** · Drapeaux : **${count(grid, FLAGGED)}** · Solde : **${currency.format(balance)}**`,
        bestTime !== null && `Ton record : **${formatSeconds(bestTime)}**`,
        reward < LEVELS[level].reward && `-# Le démineur rapporte ${currency.format(DAILY_MAX_REWARD)} par jour au plus : le gain complet revient à minuit.`,
        "-# Chaque grille se termine sans deviner. Un chiffre sur fond vert a tous ses drapeaux : clique dessus pour ouvrir ses voisines.",
    ];
}

function describeResult({ level, result, payout, isRecord, startedAt, finishedAt, unlocked }, { balance, bestTime }) {
    const time = startedAt && formatSeconds(Math.max(1, Math.round((finishedAt - startedAt) / 1000)));
    const title = {
        won: `Grille réussie en ${time} !${payout > 0 ? ` +${currency.format(payout)}` : ''}`,
        lost: 'Boum ! Tu as creusé sur une mine',
        abandoned: 'Grille abandonnée',
    }[result];
    return [
        `**${title}**`,
        `Solde : **${currency.format(balance)}**${bestTime === null ? '' : ` · Ton record : **${formatSeconds(bestTime)}**${isRecord ? ' (nouveau !)' : ''}`}`,
        result === 'won' && payout < LEVELS[level].reward && `-# Tu as atteint les ${currency.format(DAILY_MAX_REWARD)} que le démineur rapporte par jour au plus. Tes victoires comptent toujours dans tes statistiques.`,
        describeUnlocked(JSON.parse(unlocked)),
        '-# Une nouvelle grille ?',
    ];
}

// Read by screen readers. Only what is visible, as on the image
function describeZone(grid, zone) {
    const { cells } = getZone(grid, zone);
    const names = { covered: 'couverte', flag: 'drapeau', 0: 'vide' };
    return cells.map(cell => {
        const content = look(grid, cell);
        return `${getCellName(grid, cell)} ${names[content] ?? content}`;
    }).join(', ');
}

async function buildMessage({ game, balance, reward, bestTime, isQuitting }) {
    const { id, userId, level, zone, payout, result } = game;
    const grid = JSON.parse(game.grid);
    const image = await drawBoard({ grid, level, reward, payout, zone, result });
    const name = `demineur-${id}.webp`;
    const lines = result ? describeResult(game, { balance, bestTime }) : describePlaying(game, grid, { balance, reward, bestTime });

    const container = new ContainerBuilder()
        .setAccentColor(COLORS[result ?? 'playing'])
        .addTextDisplayComponents(new TextDisplayBuilder().setContent([`### Démineur ${LEVELS[level].name} de <@${userId}>`, ...lines.filter(Boolean)].join('\n')))
        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL(`attachment://${name}`)
            .setDescription(result ? 'La grille terminée, avec ses mines' : describeZone(grid, zone))))
        .addActionRowComponents(result ? [buildNewRow(game)] : buildPlayingRows(game, grid, isQuitting));

    return {
        flags: MessageFlags.IsComponentsV2,
        components: [container],
        files: [new AttachmentBuilder(image, { name })],
        attachments: [], // Removes the previous image
        allowedMentions: { parse: [] },
    };
}

module.exports = buildMessage;
