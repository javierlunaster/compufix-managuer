import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query } from "@nestjs/common";
import { CashService } from "./cash.service";
import { OpenCashRegisterDto } from "./dto/open-cash-register.dto";
import { CloseCashRegisterDto } from "./dto/close-cash-register.dto";
import { CreateCashMovementDto } from "./dto/create-cash-movement.dto";
import { RecordUnrecordedDto } from "./dto/record-unrecorded.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

@Controller("cash-registers")
@Roles("Administrador", "Gerente", "Recepción", "Ventas")
export class CashController {
  constructor(private cashService: CashService) {}

  @Post("open")
  open(@Body() dto: OpenCashRegisterDto, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.cashService.open(dto, actingUser.id);
  }

  @Post(":id/close")
  close(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CloseCashRegisterDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.cashService.close(id, dto, actingUser.id);
  }

  @Get("current")
  findCurrent() {
    return this.cashService.findCurrent();
  }

  @Get()
  findAll() {
    return this.cashService.findAll();
  }

  // Solo dice si hay caja abierta (sin montos), para avisar en los
  // formularios de cobro. @Roles() vacío = cualquier usuario autenticado,
  // incluido un técnico que registra un abono.
  @Get("status")
  @Roles()
  getStatus() {
    return this.cashService.getStatus();
  }

  // Cobros que no entraron a ninguna caja por no haber una abierta.
  @Get("unrecorded")
  findUnrecorded(@Query("days") days?: string) {
    const daysNum = days ? Number(days) : 30;
    if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 365) {
      throw new BadRequestException("days debe ser un número entre 1 y 365");
    }
    return this.cashService.findUnrecordedCollections(daysNum);
  }

  @Post("unrecorded/:kind/:id")
  recordUnrecorded(
    @Param("kind") kind: string,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: RecordUnrecordedDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    if (kind !== "payment" && kind !== "sale" && kind !== "service-job") {
      throw new BadRequestException("Tipo de cobro no válido");
    }
    return this.cashService.recordUnrecordedCollection(kind, id, actingUser.id, dto.paymentMethod);
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.cashService.findOne(id);
  }

  @Post("movements")
  createMovement(
    @Body() dto: CreateCashMovementDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.cashService.createMovement(dto, actingUser.id);
  }
}
