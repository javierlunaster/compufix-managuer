const currencyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function formatCurrency(value: string | number | { toString(): string }): string {
  const num = Number(value);
  return currencyFormatter.format(Number.isFinite(num) ? num : 0);
}

/**
 * Hay dos clases de fecha en el sistema:
 * - Momentos reales (cuándo se recibió una orden, cuándo se pagó): se
 *   muestran en hora de Colombia. El servidor corre en UTC, así que sin
 *   esto una orden recibida a las 8 p. m. salía en el PDF con la fecha
 *   del día siguiente.
 * - Fechas de calendario escogidas en un selector de fecha (validez de
 *   una cotización, fecha de una cuenta de cobro, fin de garantía
 *   corregido a mano): llegan como "AAAA-MM-DD" y se guardan a las 00:00
 *   UTC. Esas se muestran tal cual, en UTC, porque pasarlas a hora de
 *   Colombia las correría al día anterior.
 */
export function isCalendarDate(d: Date): boolean {
  return (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  );
}

export function displayTimeZone(d: Date): string {
  return isCalendarDate(d) ? "UTC" : "America/Bogota";
}

const dateFormatterBogota = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

const dateFormatterUtc = new Intl.DateTimeFormat("es-CO", {
  timeZone: "UTC",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(value: string | Date): string {
  const d = new Date(value);
  return (isCalendarDate(d) ? dateFormatterUtc : dateFormatterBogota).format(d);
}

export function formatDateTime(value: string | Date): string {
  return dateTimeFormatter.format(new Date(value));
}
