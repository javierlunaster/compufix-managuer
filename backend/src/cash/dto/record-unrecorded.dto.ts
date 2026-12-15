import { IsEnum, IsOptional } from "class-validator";
import { PaymentMethod } from "@prisma/client";

export class RecordUnrecordedDto {
  // Para las cuentas de cobro de servicios externos, que no guardan cómo
  // pagó el cliente. Si no se indica, se usa el método del cobro original
  // (o efectivo si no lo tiene).
  @IsOptional()
  @IsEnum(PaymentMethod, { message: "Método de pago no válido" })
  paymentMethod?: PaymentMethod;
}
