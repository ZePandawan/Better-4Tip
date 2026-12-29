// To rename the currency, change these two names, then register the commands again (/tips takes its name from `plural`)
const NAME = { singular: 'Tip', plural: 'Tips' };

module.exports = {
    ...NAME,
    startingBalance: 1000,
    dailyAmount: 200,
    // Added for each day in a row, up to the maximum. Missing a day starts over at `dailyAmount`
    dailyStreakBonus: 50,
    dailyMaxAmount: 500,
    // In French, the plural starts at 2
    format: amount => `${amount.toLocaleString('fr-FR')} ${Math.abs(amount) >= 2 ? NAME.plural : NAME.singular}`,
};
