-- CreateTable
CREATE TABLE "SlotJackpot" (
    "guildId" TEXT NOT NULL PRIMARY KEY,
    "amount" INTEGER NOT NULL,
    CONSTRAINT "SlotJackpot_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SlotSpin" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "bet" INTEGER NOT NULL,
    "stops" TEXT NOT NULL,
    "payout" INTEGER NOT NULL,
    "jackpotBefore" INTEGER NOT NULL,
    "jackpotAfter" INTEGER NOT NULL,
    "unlocked" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "SlotSpin_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
