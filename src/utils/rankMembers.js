const { escapeMarkdown } = require("discord.js");
const writeLogs = require("./writeLogs");

const MAX_RANKS = 10;
const MAX_FETCHED = 100; // Discord's limit for one request
const MEDALS = ['🥇', '🥈', '🥉'];

// Removes the members who left from the first rows, already sorted: they keep what they have, but not their rank.
// Also returns the members found, or null if Discord didn't answer
async function filterRows(guild, rows) {
    const top = rows.slice(0, MAX_FETCHED).map(({ userId }) => userId);
    if (top.length === 0) return { rows, members: null };
    try {
        const members = await guild.members.fetch({ user: top });
        return { rows: rows.filter(({ userId }, i) => i >= MAX_FETCHED || members.has(userId)), members };
    } catch (error) {
        writeLogs(`WARNING ranking of ${guild.id}: ${error.stack || error}`);
        return { rows, members: null };
    }
}

// The rank of a member from 1, or null without one
async function getRank(guild, allRows, userId) {
    const { rows } = await filterRows(guild, allRows);
    return rows.findIndex(row => row.userId === userId) + 1 || null;
}

// The first members, one per line, then the place of this one if they are further down. `describe` gives the text after the name
async function describeRanking(guild, allRows, userId, describe) {
    const { rows, members } = await filterRows(guild, allRows);
    const describeRow = (row, i) => {
        const member = members?.get(row.userId);
        const name = member ? escapeMarkdown(member.displayName) : `<@${row.userId}>`;
        return `${MEDALS[i] ?? `**${i + 1}.**`} ${name} · ${describe(row)}`;
    };
    const lines = rows.slice(0, MAX_RANKS).map(describeRow);
    const rank = rows.findIndex(row => row.userId === userId);
    if (rank >= MAX_RANKS) lines.push('', `Ta place : ${describeRow(rows[rank], rank)}`);
    return lines.join('\n');
}

module.exports = { describeRanking, getRank };
