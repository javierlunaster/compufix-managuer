import { IsBoolean, IsOptional } from "class-validator";

export class SendSpecialDateCampaignDto {
  /**
   * Confirma reenviar una campaña que ya se mandó este año. Sin esto, un
   * segundo intento se rechaza — ver SpecialDateCampaignsService.send().
   */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
