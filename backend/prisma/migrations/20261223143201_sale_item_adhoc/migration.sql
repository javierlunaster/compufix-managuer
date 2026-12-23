-- DropForeignKey
ALTER TABLE "sale_items" DROP CONSTRAINT "sale_items_productId_fkey";

-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "description" TEXT,
ADD COLUMN     "unitCost" DECIMAL(12,2),
ALTER COLUMN "productId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
