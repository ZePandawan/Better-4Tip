-- CreateTable
CREATE TABLE "MinesweeperGame" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "level" TEXT NOT NULL,
    "grid" TEXT NOT NULL,
    "zone" INTEGER NOT NULL,
    "isFlagging" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "result" TEXT,
    "payout" INTEGER NOT NULL DEFAULT 0,
    "isRecord" BOOLEAN NOT NULL DEFAULT false,
    "unlocked" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "MinesweeperGame_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MinesweeperRecord" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "bestTime" INTEGER NOT NULL,
    "paidOn" TEXT NOT NULL,
    "paid" INTEGER NOT NULL,

    PRIMARY KEY ("guildId", "userId", "level"),
    CONSTRAINT "MinesweeperRecord_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MinesweeperGame_guildId_userId_key" ON "MinesweeperGame"("guildId", "userId");

