const currency = require("../config/currency");
const { CARD_BACKS } = require("../config/shop");
const { LEVELS } = require("../games/minesweeper/rules");
const findLoan = require("../utils/findLoan");

// The keys are saved in the database, so they must not change. To add an achievement, add a line here
const ACHIEVEMENTS = [
    { key: 'firstGame', emoji: '🐾', name: 'Premiers pas', description: 'Jouer une partie', isEarned: ({ played }) => played >= 1 },
    { key: 'games100', emoji: '🎲', name: 'Habitué', description: 'Jouer 100 parties', isEarned: ({ played }) => played >= 100 },
    { key: 'games1000', emoji: '🎩', name: 'Pilier du casino', description: 'Jouer 1 000 parties', isEarned: ({ played }) => played >= 1000 },
    { key: 'wins5', emoji: '🔥', name: 'En feu', description: 'Gagner 5 parties de suite au même jeu', isEarned: ({ bestWinStreak }) => bestWinStreak >= 5 },
    { key: 'blackjack', emoji: '🃏', name: 'Vingt et un', description: 'Faire un blackjack', isEarned: ({ blackjack }) => blackjack.highlights >= 1 },
    { key: 'blackjacks2', emoji: '✌️', name: 'Doublé', description: 'Faire 2 blackjacks de suite', isEarned: ({ blackjack }) => blackjack.highlightStreak >= 2 },
    { key: 'blackjacks3', emoji: '👑', name: 'Triplé royal', description: 'Faire 3 blackjacks de suite', isEarned: ({ blackjack }) => blackjack.highlightStreak >= 3 },
    { key: 'straight', emoji: '🎯', name: 'En plein dans le mille', description: 'Gagner sur un numéro plein à la roulette', isEarned: ({ roulette }) => roulette.highlights >= 1 },
    { key: 'jackpot', emoji: '🎰', name: 'Jackpot !', description: 'Aligner trois pandas à la machine à sous', isEarned: ({ slots }) => slots.highlights >= 1 },
    { key: 'scratchPandas', emoji: '🎫', name: 'Patte en or', description: 'Trouver trois pandas sur un ticket à gratter', isEarned: ({ scratch }) => scratch.highlights >= 1 },
    { key: 'mineFirst', emoji: '🌱', name: 'Première grille', description: 'Réussir une grille au démineur', isEarned: ({ minesweeper }) => minesweeper.won >= 1 },
    { key: 'mineAllLevels', emoji: '🧭', name: 'Tour complet', description: 'Réussir une grille de chaque niveau au démineur', isEarned: ({ mineTimes }) => Object.keys(LEVELS).every(level => level in mineTimes) },
    { key: 'mineNoFlag', emoji: '🪶', name: 'Patte légère', description: 'Réussir une grille au démineur sans poser de drapeau', isEarned: ({ feats }) => feats.includes('noFlag') },
    { key: 'mineFast', emoji: '⚡', name: 'Panda éclair', description: 'Réussir une grille Moyen au démineur en moins de 2 minutes', isEarned: ({ mineTimes }) => mineTimes.medium < 120 },
    { key: 'mine50', emoji: '🎖️', name: 'Démineur confirmé', description: 'Réussir 50 grilles au démineur', isEarned: ({ minesweeper }) => minesweeper.won >= 50 },
    { key: 'mineExpert', emoji: '💣', name: 'Démineur en chef', description: 'Réussir une grille Expert au démineur', isEarned: ({ minesweeper }) => minesweeper.highlights >= 1 },
    { key: 'win1000', emoji: '💰', name: 'Jolie prise', description: `Gagner ${currency.format(1000)} en une partie`, isEarned: ({ biggestWin }) => biggestWin >= 1000 },
    { key: 'win10000', emoji: '💎', name: 'Le gros lot', description: `Gagner ${currency.format(10000)} en une partie`, isEarned: ({ biggestWin }) => biggestWin >= 10000 },
    { key: 'rich', emoji: '🏦', name: 'Panda fortuné', description: `Avoir ${currency.format(10000)}`, isEarned: ({ balance }) => balance >= 10000 },
    { key: 'generous', emoji: '🎁', name: 'Cœur sur la patte', description: `Donner ${currency.format(1000)} au total`, isEarned: ({ donated }) => donated >= 1000 },
    { key: 'daily7', emoji: '📅', name: 'Fidèle au poste', description: 'Récupérer le cadeau 7 jours de suite', isEarned: ({ dailyStreak }) => dailyStreak >= 7 },
    { key: 'daily30', emoji: '🗓️', name: 'Un mois sans faute', description: 'Récupérer le cadeau 30 jours de suite', isEarned: ({ dailyStreak }) => dailyStreak >= 30 },
    { key: 'firstPurchase', emoji: '🛍️', name: 'Premier achat', description: 'Acheter un article à la boutique', isEarned: ({ items }) => items.length >= 1 },
    { key: 'allBacks', emoji: '🎴', name: 'Collectionneur', description: 'Posséder tous les dos de cartes', isEarned: ({ items }) => CARD_BACKS.every(({ key, price }) => price === 0 || items.includes(`back-${key}`)) },
];

const NO_GAME = { played: 0, won: 0, staked: 0, paid: 0, biggestWin: 0, winStreak: 0, bestWinStreak: 0, highlights: 0, highlightStreak: 0 };

// Statistics by game, with zeros for the games never played
async function readStats(tx, guildId, userId) {
    const stats = { blackjack: NO_GAME, roulette: NO_GAME, slots: NO_GAME, scratch: NO_GAME, minesweeper: NO_GAME };
    for (const row of await tx.gameStats.findMany({ where: { guildId, userId } })) stats[row.game] = row;
    return stats;
}

// Saves what the member has just earned, and returns the new keys. To call after the changes, in the same transaction.
// `feats` lists what the game that just ended had of special and that isn't saved anywhere else
async function unlockAchievements(tx, guildId, userId, feats = []) {
    const known = await tx.achievement.findMany({ where: { guildId, userId } });
    const missing = ACHIEVEMENTS.filter(({ key }) => !known.some(achievement => achievement.key === key));
    if (missing.length === 0) return [];

    const wallet = await tx.wallet.findUnique({ where: { guildId_userId: { guildId, userId } } });
    const loan = await findLoan(tx, guildId, userId);
    const purchases = await tx.purchase.findMany({ where: { guildId, userId } });
    const stats = await readStats(tx, guildId, userId);
    const mineRecords = await tx.minesweeperRecord.findMany({ where: { guildId, userId } });
    const games = Object.values(stats);
    const facts = {
        ...wallet,
        balance: wallet.balance - (loan?.remaining ?? 0), // Borrowed money doesn't make anyone rich
        ...stats,
        feats,
        mineTimes: Object.fromEntries(mineRecords.map(({ level, bestTime }) => [level, bestTime])), // Only the levels already won
        items: purchases.map(({ item }) => item),
        played: games.reduce((sum, { played }) => sum + played, 0),
        biggestWin: Math.max(...games.map(({ biggestWin }) => biggestWin)),
        bestWinStreak: Math.max(...games.map(({ bestWinStreak }) => bestWinStreak)),
    };
    const keys = missing.filter(({ isEarned }) => isEarned(facts)).map(({ key }) => key);
    for (const key of keys) await tx.achievement.create({ data: { guildId, userId, key } });
    return keys;
}

// Adds a finished game to the statistics, once its winnings are in the wallet. Returns the keys of the new achievements.
// A highlight is the best thing that can happen in the game: a blackjack, a single number at roulette, the jackpot of the slot machine,
// three pandas on a scratch card, or an expert grid at minesweeper.
// `outcome` is 1 for a win, 0 for a bet given back and -1 for a loss. It follows from the money, except in a free game
async function recordGame(tx, { guildId, userId, game, stake, payout, isHighlight, outcome = Math.sign(payout - stake), feats }) {
    const previous = (await readStats(tx, guildId, userId))[game];
    const profit = payout - stake;
    // Getting the bet back neither continues nor ends a series of wins
    const winStreak = outcome > 0 ? previous.winStreak + 1 : outcome === 0 ? previous.winStreak : 0;
    const data = {
        played: previous.played + 1,
        won: previous.won + (outcome > 0 ? 1 : 0),
        staked: previous.staked + stake,
        paid: previous.paid + payout,
        biggestWin: Math.max(previous.biggestWin, profit),
        winStreak,
        bestWinStreak: Math.max(previous.bestWinStreak, winStreak),
        highlights: previous.highlights + (isHighlight ? 1 : 0),
        highlightStreak: isHighlight ? previous.highlightStreak + 1 : 0,
    };
    await tx.gameStats.upsert({
        where: { guildId_userId_game: { guildId, userId, game } },
        create: { guildId, userId, game, ...data },
        update: data,
    });
    return unlockAchievements(tx, guildId, userId, feats);
}

// One line for the message where the achievements were earned, or null without any
function describeUnlocked(keys) {
    const names = ACHIEVEMENTS.filter(({ key }) => keys.includes(key)).map(({ emoji, name }) => `${emoji} **${name}**`);
    if (names.length === 0) return null;
    return `Succès débloqué${names.length > 1 ? 's' : ''} : ${names.join(', ')}`;
}

module.exports = { ACHIEVEMENTS, describeUnlocked, readStats, recordGame, unlockAchievements };
