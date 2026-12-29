const prisma = require("./database");
const currency = require("../config/currency");

const TIME_ZONE = 'Europe/Paris';

// Money only moves inside prisma.$transaction: transactions run one after the other, so a balance
// read there can't change before it is written. Check everything before the first write.

// Returns the wallet, created on first use
function getWallet(tx, guildId, userId) {
    return tx.wallet.upsert({
        where: { guildId_userId: { guildId, userId } },
        create: {
            userId,
            balance: currency.startingBalance,
            // A wallet needs its Guild row, created here on the first one
            guild: { connectOrCreate: { where: { id: guildId }, create: { id: guildId } } },
        },
        update: {},
    });
}

// Adds the amount to the balance, or removes it when negative, and returns the new balance
async function moveMoney(tx, guildId, userId, amount) {
    const { balance } = await tx.wallet.update({
        where: { guildId_userId: { guildId, userId } },
        data: { balance: { increment: amount } },
    });
    return balance;
}

// The gift comes back at midnight in Paris. Returns whether it was given, and the balance
function claimDaily(guildId, userId) {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE }); // 2026-12-31
    return prisma.$transaction(async tx => {
        const { balance, lastDailyOn } = await getWallet(tx, guildId, userId);
        if (lastDailyOn === today) return { isGiven: false, balance };
        const wallet = await tx.wallet.update({
            where: { guildId_userId: { guildId, userId } },
            data: { balance: { increment: currency.dailyAmount }, lastDailyOn: today },
        });
        return { isGiven: true, balance: wallet.balance };
    });
}

module.exports = { getWallet, moveMoney, claimDaily };
