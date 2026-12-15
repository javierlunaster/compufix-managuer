-- AlterTable
ALTER TABLE "business_settings" ADD COLUMN     "notificationEmail" TEXT;

-- AlterTable
ALTER TABLE "customer_quotations" ADD COLUMN     "respondedAt" TIMESTAMP(3);

