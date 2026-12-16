import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from "@nestjs/common";
import { SalesService } from "./sales.service";
import { CreateSaleDto } from "./dto/create-sale.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

@Controller("sales")
export class SalesController {
  constructor(private salesService: SalesService) {}

  // Mismo criterio que ya usa CashController para las acciones que mueven
  // dinero/stock: Administrador, Gerente, Recepción y Ventas — nunca
  // Técnico ni Inventario. Crear/consultar ventas se deja igual de
  // abierto que antes (ver findAll/findOne/findPending abajo); solo
  // crear y anular quedan restringidos — anular revierte stock y caja.
  @Post()
  @Roles("Administrador", "Gerente", "Recepción", "Ventas")
  create(@Body() dto: CreateSaleDto, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.salesService.create(dto, actingUser.id);
  }

  @Get()
  findAll(
    @Query("customerId") customerId?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
  ) {
    return this.salesService.findAll({
      customerId: customerId ? Number(customerId) : undefined,
      search,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  // Antes de ":id" por la misma razón que en ScrapBoardsController: si no,
  // Nest intentaría interpretar "pending" como un id de venta.
  @Get("pending")
  findPending() {
    return this.salesService.findPending();
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.salesService.findOne(id);
  }

  @Post(":id/cancel")
  @Roles("Administrador", "Gerente", "Recepción", "Ventas")
  cancel(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.salesService.cancel(id, actingUser.id);
  }
}
