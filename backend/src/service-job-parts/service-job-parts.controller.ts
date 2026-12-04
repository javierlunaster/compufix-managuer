import { Controller, Get, Post, Delete, Body, Param, ParseIntPipe } from "@nestjs/common";
import { ServiceJobPartsService } from "./service-job-parts.service";
import { CreateServiceJobPartDto } from "./dto/create-service-job-part.dto";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

// Sin @Roles(): mismo criterio abierto que ServiceJobsController — agregar
// un repuesto usado en sitio lo registra cualquier personal, no solo
// Administrador/Gerente.
@Controller("service-jobs/:serviceJobId/parts")
export class ServiceJobPartsController {
  constructor(private serviceJobPartsService: ServiceJobPartsService) {}

  @Post()
  create(
    @Param("serviceJobId", ParseIntPipe) serviceJobId: number,
    @Body() dto: CreateServiceJobPartDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.serviceJobPartsService.create(serviceJobId, dto, actingUser.id);
  }

  @Get()
  findAll(@Param("serviceJobId", ParseIntPipe) serviceJobId: number) {
    return this.serviceJobPartsService.findAllForJob(serviceJobId);
  }

  @Delete(":partId")
  remove(
    @Param("serviceJobId", ParseIntPipe) serviceJobId: number,
    @Param("partId", ParseIntPipe) partId: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.serviceJobPartsService.remove(serviceJobId, partId, actingUser.id);
  }
}
