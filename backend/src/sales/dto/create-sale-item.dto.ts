import { IsInt, IsNumber, IsOptional, IsString, Min } from "class-validator";

export class CreateSaleItemDto {
  /**
   * Producto del catálogo a descontar de inventario. Si se omite, se
   * entiende como un ítem ad-hoc (ver `description`/`unitCost`) — una
   * compra puntual revendida en esta venta que no toca el catálogo ni el
   * stock.
   */
  @IsOptional()
  @IsInt()
  productId?: number;

  /**
   * Etiqueta del ítem cuando no viene del catálogo (productId vacío).
   * Obligatoria en ese caso — ver SalesService.create().
   */
  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  // Si no se envía, se usa Product.salePrice — el vendedor puede ajustarlo
  // caso a caso (ej. un descuento puntual en mostrador). En un ítem ad-hoc
  // sin unitPrice, se cobra igual al costo (unitCost).
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  /**
   * Costo real de este ítem para el taller. Solo aplica (y es
   * obligatorio) para un ítem ad-hoc: con productId el costo de catálogo
   * nunca se guarda en SaleItem (no se trackea para ventas normales).
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;
}
