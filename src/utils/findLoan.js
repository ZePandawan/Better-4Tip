// Returns the loan that the member still has to repay, or null without one. It is late once `dueAt` has passed
function findLoan(tx, guildId, userId) {
    return tx.loan.findFirst({ where: { guildId, userId, remaining: { gt: 0 } } });
}

module.exports = findLoan;
