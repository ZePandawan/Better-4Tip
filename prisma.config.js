const path = require("node:path");
const { defineConfig } = require("prisma/config");

module.exports = defineConfig({
    schema: "prisma/schema.prisma",
    migrations: { path: "prisma/migrations" },
    // Same file as the one opened by src/services/database.js (Prisma Studio requires the file:/// form)
    datasource: { url: `file://${path.join(__dirname, "prisma", "database.db")}` },
});
