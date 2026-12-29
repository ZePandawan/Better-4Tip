-- CreateTable
CREATE TABLE "RouletteTable" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "round" INTEGER NOT NULL DEFAULT 1,
    "spinAt" DATETIME,
    "result" INTEGER,
    "displayed" BOOLEAN NOT NULL DEFAULT true,
    "history" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "RouletteTable_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RoulettePlayer" (
    "tableId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "seat" INTEGER NOT NULL DEFAULT 0,
    "chip" INTEGER NOT NULL,
    "bets" TEXT NOT NULL DEFAULT '{}',
    "lastBets" TEXT NOT NULL DEFAULT '{}',
    "isReady" BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY ("tableId", "userId"),
    CONSTRAINT "RoulettePlayer_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "RouletteTable" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "RouletteTable_channelId_key" ON "RouletteTable"("channelId");

-- CreateIndex
CREATE INDEX "RouletteTable_result_spinAt_idx" ON "RouletteTable"("result", "spinAt");
