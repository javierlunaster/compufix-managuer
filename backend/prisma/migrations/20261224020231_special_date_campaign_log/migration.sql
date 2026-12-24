-- CreateTable
CREATE TABLE "special_date_campaign_logs" (
    "id" SERIAL NOT NULL,
    "campaignKey" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sentCount" INTEGER NOT NULL,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "special_date_campaign_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "special_date_campaign_logs_campaignKey_year_key" ON "special_date_campaign_logs"("campaignKey", "year");

-- AddForeignKey
ALTER TABLE "special_date_campaign_logs" ADD CONSTRAINT "special_date_campaign_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
