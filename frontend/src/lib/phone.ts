// Misma regla que backend/src/common/utils/normalize-phone.util.ts — se
// guarda duplicada (no hay un paquete compartido entre frontend y
// backend) porque además de normalizar al guardar, el botón de WhatsApp
// de Clientes tiene que funcionar también con números que ya existían en
// la base de datos ANTES de este cambio, guardados en formatos distintos.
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

/** `null` si el teléfono no alcanza a verse como un número real (muy corto, vacío). */
export function whatsappUrlForPhone(phone: string | null | undefined): string | null {
  const normalized = normalizePhone(phone);
  if (!normalized || normalized.length < 10) return null;
  return `https://wa.me/${normalized}`;
}
