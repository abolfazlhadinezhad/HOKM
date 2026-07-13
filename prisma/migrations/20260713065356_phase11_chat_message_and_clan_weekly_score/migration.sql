-- فاز ۱۱ — اجتماعی و کلن
-- توجه: مدل‌های Clan / ClanMember / ClanWar / FriendRequest / Friendship از قبل
-- در migration اولیه (20260703115915_init) ساخته شده بودن (فاز ۱ - طراحی
-- دیتابیس جلوتر از پیاده‌سازی رفته بود). این migration فقط دو چیز جدیدی که
-- در فاز ۱۱ واقعاً لازم شدن رو اضافه می‌کنه: جدول ChatMessage (پیام‌های
-- پایدار DIRECT/CLAN) و ClanWeeklyScore (نسخه‌ی ساده‌ی رقابت هفتگی کلن‌ها).

-- CreateEnum
CREATE TYPE "ChatContextType" AS ENUM ('DIRECT', 'CLAN');

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "contextType" "ChatContextType" NOT NULL,
    "senderId" TEXT NOT NULL,
    "conversationKey" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClanWeeklyScore" (
    "id" TEXT NOT NULL,
    "clanId" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClanWeeklyScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatMessage_contextType_conversationKey_createdAt_idx" ON "ChatMessage"("contextType", "conversationKey", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_senderId_idx" ON "ChatMessage"("senderId");

-- CreateIndex
CREATE INDEX "ClanWeeklyScore_weekStart_score_idx" ON "ClanWeeklyScore"("weekStart", "score");

-- CreateIndex
CREATE UNIQUE INDEX "ClanWeeklyScore_clanId_weekStart_key" ON "ClanWeeklyScore"("clanId", "weekStart");

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClanWeeklyScore" ADD CONSTRAINT "ClanWeeklyScore_clanId_fkey" FOREIGN KEY ("clanId") REFERENCES "Clan"("id") ON DELETE CASCADE ON UPDATE CASCADE;