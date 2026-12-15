import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
} from "@nestjs/common";
import { ProductsService } from "./products.service";
import { LowStockExportService } from "./low-stock-export.service";
import { TurnoverReportService } from "./turnover-report.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser, AuthenticatedUser } from "../auth/decorators/current-user.decorator";

@Controller("products")
export class ProductsController {
  constructor(
    private productsService: ProductsService,
    private lowStockExport: LowStockExportService,
    private turnoverReport: TurnoverReportService,
  ) {}

  @Post()
  @Roles("Administrador", "Inventario")
  create(@Body() dto: CreateProductDto, @CurrentUser() actingUser: AuthenticatedUser) {
    return this.productsService.create(dto, actingUser.id);
  }

  // GET /products?search=&categoryId=&lowStockOnly=true
  // lowStockOnly cubre "repuestos con inventario bajo" del Dashboard
  // (sección 4 del brief), aunque el Dashboard en sí llega en otra fase.
  @Get()
  findAll(
    @Query("search") search?: string,
    @Query("categoryId") categoryId?: string,
    @Query("lowStockOnly") lowStockOnly?: string,
  ) {
    return this.productsService.findAll({
      search,
      categoryId: categoryId ? Number(categoryId) : undefined,
      lowStockOnly: lowStockOnly === "true",
    });
  }

  // GET /products/low-stock/export — descarga el Excel de stock bajo.
  // Va antes de ":id" para que Nest no intente leer "low-stock" como id.
  @Get("low-stock/export")
  async exportLowStock() {
    const { buffer, filename } = await this.lowStockExport.generate();
    return new StreamableFile(buffer, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      disposition: `attachment; filename="${filename}"`,
    });
  }

  // GET /products/turnover-report?days=90 — ver TurnoverReportService.
  // Igual que low-stock/export, va antes de ":id".
  @Get("turnover-report")
  async getTurnoverReport(@Query("days") days?: string) {
    return this.turnoverReport.getReport(days ? Number(days) : 90);
  }

  @Get("turnover-report/export")
  async exportTurnoverReport(@Query("days") days?: string) {
    const { buffer, filename } = await this.turnoverReport.exportExcel(
      days ? Number(days) : 90,
    );
    return new StreamableFile(buffer, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  // GET /products/:id/turnover-trend?months=6 — tendencia mensual de
  // rotación de un producto puntual, ver TurnoverReportService.
  @Get(":id/turnover-trend")
  async getProductTurnoverTrend(
    @Param("id", ParseIntPipe) id: number,
    @Query("months") months?: string,
  ) {
    return this.turnoverReport.getProductTrend(id, months ? Number(months) : 6);
  }

  @Patch(":id")
  @Roles("Administrador", "Inventario")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.productsService.update(id, dto, actingUser.id);
  }

  @Patch(":id/deactivate")
  @Roles("Administrador", "Inventario")
  deactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.productsService.deactivate(id, actingUser.id);
  }

  @Patch(":id/reactivate")
  @Roles("Administrador", "Inventario")
  reactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() actingUser: AuthenticatedUser,
  ) {
    return this.productsService.reactivate(id, actingUser.id);
  }
}
