const { SlashCommandBuilder, EmbedBuilder, InteractionContextType, MessageFlags } = require("discord.js");
const currency = require("../config/currency");
const { ACHIEVEMENTS, readStats } = require("../services/achievements");
const prisma = require("../services/database");
const { getStreak, getWallet } = require("../services/wallet");
const writeLogs = require("../utils/writeLogs");

const GAMES = [
    { key: 'blackjack', name: '🃏 Blackjack', highlights: 'Blackjacks' },
    { key: 'roulette', name: '🎡 Roulette', highlights: 'Numéros pleins gagnés' },
    { key: 'slots', name: '🎰 Machine à sous', highlights: 'Jackpots' },
    { key: 'scratch', name: '🎫 Tickets à gratter', highlights: 'Gros lots' },
    { key: 'minesweeper', name: '💣 Démineur', highlights: 'Grilles Expert' },
];

exports.data = new SlashCommandBuilder()
    .setName('stats')
    .setDescription("Affiche les statistiques de jeu et les succès d'un membre")
    .setContexts(InteractionContextType.Guild)
    .addUserOption(option => option
        .setName('membre')
        .setDescription('Le membre à consulter (toi si vide)'));

function describeGame({ played, won, staked, paid, biggestWin, winStreak, bestWinStreak, highlights }, label) {
    if (played === 0) return 'Aucune partie';
    const profit = paid - staked;
    return [
        `Parties : **${played.toLocaleString('fr-FR')}**`,
        `Gagnées : **${won.toLocaleString('fr-FR')}** (${Math.round(won / played * 100)} %)`,
        `Plus gros gain : **${currency.format(biggestWin)}**`,
        `Bilan : **${profit > 0 ? '+' : ''}${currency.format(profit)}**`,
        `Victoires de suite : **${winStreak}** (record : ${bestWinStreak})`,
        `${label} : **${highlights.toLocaleString('fr-FR')}**`,
    ].join('\n');
}

exports.run = async (client, interaction) => {
    const { guildId } = interaction;
    const user = interaction.options.getUser('membre') ?? interaction.user;
    if (user.bot) {
        await interaction.reply({ content: 'Les bots ne jouent pas.', flags: MessageFlags.Ephemeral });
        return;
    }

    let wallet;
    let stats;
    let unlocked;
    try {
        [wallet, stats, unlocked] = await prisma.$transaction(async tx => [
            await getWallet(tx, guildId, user.id),
            await readStats(tx, guildId, user.id),
            (await tx.achievement.findMany({ where: { guildId, userId: user.id } })).map(({ key }) => key),
        ]);
    } catch (error) {
        writeLogs(`ERROR /stats: ${error.stack || error}`);
        await interaction.reply({
            content: "Une erreur est survenue avec la base de données. Le détail est dans les logs du bot.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const streak = getStreak(wallet);
    const isUnlocked = ({ key }) => unlocked.includes(key);
    const earned = ACHIEVEMENTS.filter(isUnlocked);
    const statistics = new EmbedBuilder()
        .setColor("#e8b64c")
        .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
        .setTitle('Statistiques')
        .setThumbnail(user.displayAvatarURL())
        .setDescription([
            `Solde : **${currency.format(wallet.balance)}**`,
            `Cadeau du jour : **${streak} jour${streak > 1 ? 's' : ''}** de suite`,
            `Dons : **${currency.format(wallet.donated)}**`,
        ].join('\n'))
        .addFields(GAMES.map(({ key, name, highlights }) => ({ name, value: describeGame(stats[key], highlights), inline: true })));
    const achievements = new EmbedBuilder()
        .setColor("#e8b64c")
        .setTitle(`Succès : ${earned.length}/${ACHIEVEMENTS.length}`)
        .setDescription([
            ...earned.map(({ emoji, name, description }) => `${emoji} **${name}** · ${description}`),
            ...ACHIEVEMENTS.filter(achievement => !isUnlocked(achievement)).map(({ name, description }) => `🔒 ${name} · ${description}`),
        ].join('\n'));
    await interaction.reply({ embeds: [statistics, achievements] });
};
