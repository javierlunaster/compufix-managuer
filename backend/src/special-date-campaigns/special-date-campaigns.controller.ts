import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { SpecialDateCampaignsService } from "./special-date-campaigns.service";
import { SendSpecialDateCampaignDto } from "./dto/send-special-date-campaign.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

// Manda un correo a TODOS los clientes activos con correo registrado —
// mismo nivel de sensibilidad que Finanzas, nunca algo que un Técnico o
// Recepción deba poder disparar por accidente.
@Controller("special-date-campaigns")
@Roles("Administrador", "Gerente")
export class SpecialDateCampaignsController {
  constructor(private service: SpecialDateCampaignsService) {}

  @Get()
  findAll() {
    return this.service.list();
  }

  @Get(":key/preview")
  preview(@Param("key") key: string) {
    return this.service.preview(key);
  }

  @Post(":key/send")
  send(
    @Param("key") key: string,
    @Body() dto: SendSpecialDateCampaignDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.service.send(key, dto.force ?? false, actingUser.id);
  }
}
