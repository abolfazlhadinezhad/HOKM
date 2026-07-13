-- CreateEnum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED');

-- CreateTable
CREATE TABLE "DailyLoginClaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "claimDate" TIMESTAMP(3) NOT NULL,
    "streakDay" INTEGER NOT NULL,
    "rewardCoin" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyLoginClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GemPackage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gemAmount" INTEGER NOT NULL,
    "priceToman" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GemPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gemPackageId" TEXT NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "gemAmount" INTEGER NOT NULL,
    "authority" TEXT,
    "refId" TEXT,
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DailyLoginClaim_userId_claimDate_idx" ON "DailyLoginClaim"("userId", "claimDate");

-- CreateIndex
CREATE UNIQUE INDEX "DailyLoginClaim_userId_claimDate_key" ON "DailyLoginClaim"("userId", "claimDate");

-- CreateIndex
CREATE INDEX "GemPackage_isActive_sortOrder_idx" ON "GemPackage"("isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_authority_key" ON "PaymentOrder"("authority");

-- CreateIndex
CREATE INDEX "PaymentOrder_userId_status_idx" ON "PaymentOrder"("userId", "status");

-- CreateIndex
CREATE INDEX "PaymentOrder_authority_idx" ON "PaymentOrder"("authority");

-- AddForeignKey
ALTER TABLE "DailyLoginClaim" ADD CONSTRAINT "DailyLoginClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_gemPackageId_fkey" FOREIGN KEY ("gemPackageId") REFERENCES "GemPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
