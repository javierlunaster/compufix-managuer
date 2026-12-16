import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from "@nestjs/common";
import { PaymentStatus } from "@prisma/client";
import { ServiceJobsService } from "./service-jobs.service";
import { CreateServiceJobDto } from "./dto/create-service-job.dto";
import { RecordUnrecordedDto } from "../cash/dto/record-unrecorded.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

// Sin @Roles() para crear/consultar/registrar el pago del cliente:
// cualquier personal lo hace, igual que un abono normal (ver
// PaymentsController.create). Solo pagarle al técnico (mueve dinero de
// caja hacia afuera) queda restringido, ver abajo.
@Controller("service-jobs")
export class ServiceJobsController {
  constructor(private serviceJobsService: ServiceJobsService) {}

  @Post()
  create(@Body() dto: CreateServiceJobDto, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.serviceJobsService.create(dto, actingUser.id);
  }

  // GET /service-jobs?technicianId=&clientPaymentStatus=&technicianPaymentStatus=
  @Get()
  findAll(
    @Query("technicianId") technicianId?: string,
    @Query("clientPaymentStatus") clientPaymentStatus?: PaymentStatus,
    @Query("technicianPaymentStatus") technicianPaymentStatus?: PaymentStatus,
  ) {
    return this.serviceJobsService.findAll({
      technicianId: technicianId ? Number(technicianId) : undefined,
      clientPaymentStatus,
      technicianPaymentStatus,
    });
  }

  // Antes de ":id" por la misma razón que en ScrapBoardsController: si no,
  // "numbering-gaps" se interpretaría como un id y ParseIntPipe lo rechaza.
  @Get("numbering-gaps")
  findNumberingGaps() {
    return this.serviceJobsService.findNumberingGaps();
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.serviceJobsService.findOne(id);
  }

  // Editar/eliminar antes de que el cliente pague: mismo criterio abierto
  // que crear (ver ServiceJobsService.update/remove) — nada financiero ha
  // ocurrido todavía mientras clientPaymentStatus siga PENDING.
  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CreateServiceJobDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.serviceJobsService.update(id, dto, actingUser.id);
  }

  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.serviceJobsService.remove(id, actingUser.id);
  }

  // Registra que el cliente pagó la cuenta de cobro — dinero real
  // entrando a caja, pero mismo criterio que un abono normal: cualquier
  // personal lo puede registrar.
  @Post(":id/mark-client-paid")
  markClientPaid(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: RecordUnrecordedDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.serviceJobsService.markClientPaid(id, actingUser.id, dto.paymentMethod);
  }

  // Paga al técnico su comisión: dinero real saliendo de caja, restringido
  // igual que la devolución a un cliente (ver PaymentsController.refund).
  @Post(":id/mark-technician-paid")
  @Roles("Administrador", "Gerente")
  markTechnicianPaid(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: RecordUnrecordedDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.serviceJobsService.markTechnicianPaid(id, actingUser.id, dto.paymentMethod);
  }
}
