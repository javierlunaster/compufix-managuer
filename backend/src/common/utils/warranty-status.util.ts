import { WarrantyStatus } from "@prisma/client";

/**
 * Estado real de una garantía según su fecha. El proceso diario de
 * WarrantiesService ya guarda EXPIRED en la base de datos, pero entre
 * que la garantía vence (a cualquier hora) y la siguiente corrida puede
 * pasar casi un día — esto evita mostrar "Vigente" en ese intervalo.
 */
export function effectiveWarrantyStatus(
  warranty: { status: WarrantyStatus; warrantyEndDate: Date },
  now: Date = new Date(),
): WarrantyStatus {
  if (warranty.status === WarrantyStatus.ACTIVE && warranty.warrantyEndDate < now) {
    return WarrantyStatus.EXPIRED;
  }
  return warranty.status;
}
