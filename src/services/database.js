const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");

// Same file as the one declared in prisma.config.js
const databasePath = path.resolve(__dirname, '../../prisma/database.db');
const adapter = new PrismaBetterSqlite3({ url: `file:${databasePath}` });

const prisma = new PrismaClient({ adapter });

module.exports = prisma;
