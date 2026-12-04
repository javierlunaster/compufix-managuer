import { Module } from "@nestjs/common";
import { InventoryModule } from "../inventory/inventory.module";
import { ServiceJobPartsController } from "./service-job-parts.controller";
import { ServiceJobPartsService } from "./service-job-parts.service";

@Module({
  imports: [InventoryModule],
  controllers: [ServiceJobPartsController],
  providers: [ServiceJobPartsService],
})
export class ServiceJobPartsModule {}
