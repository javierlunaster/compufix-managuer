import { Module } from "@nestjs/common";
import { SpecialDateCampaignsController } from "./special-date-campaigns.controller";
import { SpecialDateCampaignsService } from "./special-date-campaigns.service";
import { BusinessSettingsModule } from "../business-settings/business-settings.module";

@Module({
  imports: [BusinessSettingsModule],
  controllers: [SpecialDateCampaignsController],
  providers: [SpecialDateCampaignsService],
})
export class SpecialDateCampaignsModule {}
