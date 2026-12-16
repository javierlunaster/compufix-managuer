import { QuotationStatus } from "@prisma/client";

// Solo SENT/PENDING vencen solas: una DRAFT todavía no se le ofreció al
// cliente (no tiene sentido que "venza" antes de enviarse), y
// APPROVED/REJECTED/EXPIRED/CONVERTED ya son historia cerrada.
const EXPIRABLE_STATUSES: QuotationStatus[] = [QuotationStatus.SENT, QuotationStatus.PENDING];

/**
 * Estado real de una cotización según su fecha de validez. El proceso
 * diario de QuotationsService ya guarda EXPIRED en la base de datos, pero
 * entre que vence (a cualquier hora) y la siguiente corrida puede pasar
 * casi un día — esto evita mostrarla como "Enviada"/"Pendiente" (y
 * dejarla aprobar desde el portal) en ese intervalo. Mismo criterio que
 * effectiveWarrantyStatus.
 */
export function effectiveQuotationStatus(
  quotation: { status: QuotationStatus; validUntil: Date | null },
  now: Date = new Date(),
): QuotationStatus {
  if (
    EXPIRABLE_STATUSES.includes(quotation.status) &&
    quotation.validUntil &&
    quotation.validUntil < now
  ) {
    return QuotationStatus.EXPIRED;
  }
  return quotation.status;
}
