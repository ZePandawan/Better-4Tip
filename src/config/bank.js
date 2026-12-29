// Loans of /banque. The rates apply to the amount borrowed
module.exports = {
    minLoan: 100,
    maxLoan: 5000,
    interestRate: 0.1, // Owed as soon as the Tips are borrowed, even when they are repaid early
    loanDays: 7,
    // Added for each full day late, up to the maximum
    lateRate: 0.05,
    maxLateRate: 0.5,
};
