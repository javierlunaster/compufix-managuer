-- DropForeignKey
ALTER TABLE "repair_parts" DROP CONSTRAINT "repair_parts_productId_fkey";

-- AlterTable
ALTER TABLE "repair_parts" ADD COLUMN     "description" TEXT,
ALTER COLUMN "productId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "repair_parts" ADD CONSTRAINT "repair_parts_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
