import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { QuotationStatus } from "@prisma/client";
import { QuotationsService } from "./quotations.service";
import { CreateQuotationDto } from "./dto/create-quotation.dto";
import { UpdateQuotationDto } from "./dto/update-quotation.dto";
import { UpdateQuotationStatusDto } from "./dto/update-quotation-status.dto";
import { CreateQuotationItemDto } from "./dto/create-quotation-item.dto";
import { AssignQuotationOrderDto } from "./dto/assign-quotation-order.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

@Controller("quotations")
export class QuotationsController {
  constructor(private quotationsService: QuotationsService) {}

  @Post()
  create(@Body() dto: CreateQuotationDto, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.quotationsService.create(dto, actingUser.id);
  }

  // GET /quotations?search=&status=&customerId=&page=&pageSize=
  @Get()
  findAll(
    @Query("search") search?: string,
    @Query("status") status?: QuotationStatus,
    @Query("customerId") customerId?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
  ) {
    return this.quotationsService.findAll({
      search,
      status,
      customerId: customerId ? Number(customerId) : undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.quotationsService.findOne(id);
  }

  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateQuotationDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.update(id, dto, actingUser.id);
  }

  @Patch(":id/status")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateQuotationStatusDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.updateStatus(id, dto, actingUser.id);
  }

  @Post(":id/items")
  addItem(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CreateQuotationItemDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.addItem(id, dto, actingUser.id);
  }

  @Delete(":id/items/:itemId")
  removeItem(
    @Param("id", ParseIntPipe) id: number,
    @Param("itemId", ParseIntPipe) itemId: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.removeItem(id, itemId, actingUser.id);
  }

  // Eliminar una cotización completa es lo más difícil de deshacer de
  // este controlador (a diferencia de quitar un ítem suelto, que sigue
  // abierto) — por eso es la única acción restringida por rol aquí; crear
  // y editar siguen abiertos para que un técnico pueda seguir armando la
  // cotización durante el diagnóstico, como ya funciona hoy.
  @Delete(":id")
  @Roles("Administrador", "Gerente", "Ventas")
  remove(@Param("id", ParseIntPipe) id: number, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.quotationsService.remove(id, actingUser.id);
  }

  @Patch(":id/assign-order")
  assignToOrder(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: AssignQuotationOrderDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.assignToOrder(id, dto.orderId, actingUser.id);
  }

  @Post(":id/convert")
  convert(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.quotationsService.convert(id, actingUser.id);
  }
}
