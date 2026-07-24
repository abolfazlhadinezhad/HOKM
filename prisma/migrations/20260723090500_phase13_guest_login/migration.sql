-- فاز ۱۳ — ورود مهمان
-- phoneNumber قبلاً NOT NULL بود؛ حالا هر کاربر می‌تونه بدون شماره (به‌صورت
-- مهمان) بسازه، پس این ستون nullable می‌شه. isGuest برای تشخیص حساب مهمان
-- در برابر حساب دارای شماره‌ی تایید‌شده، و deviceId برای بازیابی حساب مهمان
-- قبلی روی همون گوشی (جلوگیری از ساخت یوزر تکراری با هر بار باز شدن اپ).

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "phoneNumber" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "isGuest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "deviceId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_deviceId_key" ON "User"("deviceId");
