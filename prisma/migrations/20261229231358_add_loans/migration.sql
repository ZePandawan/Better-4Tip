-- CreateTable
CREATE TABLE "Loan" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "borrowed" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "penalties" INTEGER NOT NULL DEFAULT 0,
    "dueAt" DATETIME NOT NULL,
    "collectAt" DATETIME NOT NULL,
    "isReminded" BOOLEAN NOT NULL DEFAULT false,
    "notice" TEXT,

    PRIMARY KEY ("guildId", "userId"),
    CONSTRAINT "Loan_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Loan_remaining_collectAt_idx" ON "Loan"("remaining", "collectAt");
