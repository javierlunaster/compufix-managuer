/**
 * Normaliza un teléfono colombiano al mismo formato que ya usa el resto
 * del sistema para armar enlaces de WhatsApp (BusinessSettings.whatsappNumber,
 * mail/templates.ts): solo dígitos, con el indicativo de país "57" al
 * inicio, sin "+" ni espacios — ej. "wa.me/573001234567".
 *
 * Se limita a lo que se puede inferir con certeza (un celular local de 10
 * dígitos que empieza en 3, o uno que ya trae el 57): no reescribe un
 * número que no calce con ningún patrón conocido (fijo con indicativo de
 * ciudad, número de otro país, extensión, etc.) — mejor dejarlo como está
 * que adivinar y dañar un dato real.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.length === 10 && digits.startsWith("3")) {
    return `57${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("57")) {
    return digits;
  }
  return digits;
}
