import { IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from "class-validator";
import { CashMovementType, PaymentMethod } from "@prisma/client";

export class CreateCashMovementDto {
  @IsEnum(CashMovementType, { message: "El tipo debe ser INCOME o EXPENSE" })
  type: CashMovementType;

  // Texto libre a propósito: el brief (sección 19) da categorías de
  // ejemplo (Reparaciones, Ventas, Servicios, Abonos, Compras, Gastos,
  // Envíos, Devoluciones, Otros) pero no las convierte en un catálogo
  // cerrado — igual que en el Excel original.
  @IsString()
  @IsNotEmpty({ message: "La categoría es obligatoria" })
  category: string;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsString()
  description?: string;

  // Ej. un servicio externo subcontratado (una reparación mandada a hacer
  // afuera) pagado de caja — no siempre aplica, la mayoría de movimientos
  // no están atados a ninguna orden puntual.
  @IsOptional()
  @IsInt()
  repairOrderId?: number;

  // Efectivo si no se indica. Solo el efectivo cuenta para el arqueo del
  // cajón (ver CashService.close).
  @IsOptional()
  @IsEnum(PaymentMethod, { message: "Método de pago no válido" })
  paymentMethod?: PaymentMethod;
}
