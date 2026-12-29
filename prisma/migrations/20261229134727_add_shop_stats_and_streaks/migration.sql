-- CreateTable
CREATE TABLE "GameStats" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "played" INTEGER NOT NULL DEFAULT 0,
    "won" INTEGER NOT NULL DEFAULT 0,
    "staked" INTEGER NOT NULL DEFAULT 0,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "biggestWin" INTEGER NOT NULL DEFAULT 0,
    "winStreak" INTEGER NOT NULL DEFAULT 0,
    "bestWinStreak" INTEGER NOT NULL DEFAULT 0,
    "highlights" INTEGER NOT NULL DEFAULT 0,
    "highlightStreak" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("guildId", "userId", "game"),
    CONSTRAINT "GameStats_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Achievement" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "unlockedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("guildId", "userId", "key"),
    CONSTRAINT "Achievement_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Purchase" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("guildId", "userId", "item"),
    CONSTRAINT "Purchase_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShopRole" (
    "roleId" TEXT NOT NULL PRIMARY KEY,
    "guildId" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    CONSTRAINT "ShopRole_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ColorRole" (
    "guildId" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    PRIMARY KEY ("guildId", "color"),
    CONSTRAINT "ColorRole_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RoulettePlayer" (
    "tableId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL DEFAULT 0,
    "chip" INTEGER NOT NULL,
    "bets" TEXT NOT NULL DEFAULT '{}',
    "lastBets" TEXT NOT NULL DEFAULT '{}',
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "unlocked" TEXT NOT NULL DEFAULT '[]',

    PRIMARY KEY ("tableId", "userId"),
    CONSTRAINT "RoulettePlayer_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "RouletteTable" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RoulettePlayer" ("bets", "chip", "isReady", "lastBets", "seat", "tableId", "userId") SELECT "bets", "chip", "isReady", "lastBets", "seat", "tableId", "userId" FROM "RoulettePlayer";
DROP TABLE "RoulettePlayer";
ALTER TABLE "new_RoulettePlayer" RENAME TO "RoulettePlayer";
CREATE TABLE "new_Wallet" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL,
    "lastDailyOn" TEXT,
    "dailyStreak" INTEGER NOT NULL DEFAULT 0,
    "donated" INTEGER NOT NULL DEFAULT 0,
    "cardBack" TEXT,

    PRIMARY KEY ("guildId", "userId"),
    CONSTRAINT "Wallet_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Wallet" ("balance", "guildId", "lastDailyOn", "userId") SELECT "balance", "guildId", "lastDailyOn", "userId" FROM "Wallet";
DROP TABLE "Wallet";
ALTER TABLE "new_Wallet" RENAME TO "Wallet";
CREATE INDEX "Wallet_guildId_balance_idx" ON "Wallet"("guildId", "balance");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ShopRole_guildId_idx" ON "ShopRole"("guildId");
