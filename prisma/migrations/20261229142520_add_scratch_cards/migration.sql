-- CreateTable
CREATE TABLE "ScratchCard" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "kind" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "boxes" TEXT NOT NULL,
    "scratched" TEXT NOT NULL DEFAULT '[]',
    "payout" INTEGER NOT NULL,
    "finished" BOOLEAN NOT NULL DEFAULT false,
    "isAbandoned" BOOLEAN NOT NULL DEFAULT false,
    "displayed" BOOLEAN NOT NULL DEFAULT false,
    "unlocked" TEXT NOT NULL DEFAULT '[]',
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "ScratchCard_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ScratchCard_finished_expiresAt_idx" ON "ScratchCard"("finished", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScratchCard_guildId_userId_key" ON "ScratchCard"("guildId", "userId");
