import { IsInt, IsNumber, IsOptional, IsString, Min } from "class-validator";

export class CreateRepairPartDto {
  /**
   * Producto del catálogo a descontar de inventario. Si se omite, se
   * entiende como un repuesto ad-hoc (ver `description`/`unitCost`) — una
   * compra puntual para esta orden que no toca el catálogo ni el stock.
   */
  @IsOptional()
  @IsInt()
  productId?: number;

  /**
   * Etiqueta del repuesto cuando no viene del catálogo (productId vacío).
   * Obligatoria en ese caso — ver RepairPartsService.create().
   */
  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  /**
   * Precio cobrado al cliente por este repuesto. Con productId, si no se
   * envía se usa `Product.salePrice`. Ad-hoc, si no se envía se usa
   * `unitCost` (sin margen) — el técnico casi siempre lo ajusta a mano.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  /**
   * Costo real de este repuesto para el taller. Solo aplica (y es
   * obligatorio) para un repuesto ad-hoc: con productId el costo siempre
   * se toma de `Product.cost` en ese momento, nunca de este campo.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;
}
