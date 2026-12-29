-- CreateTable
CREATE TABLE "MemberXp" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "messageXp" INTEGER NOT NULL DEFAULT 0,
    "voiceMinutes" INTEGER NOT NULL DEFAULT 0,
    "voiceXp" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("guildId", "userId"),
    CONSTRAINT "MemberXp_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MemberXp_guildId_xp_idx" ON "MemberXp"("guildId", "xp");

