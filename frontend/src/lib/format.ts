const currencyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function formatCurrency(value: string | number): string {
  const num = typeof value === "string" ? Number(value) : value;
  return currencyFormatter.format(Number.isFinite(num) ? num : 0);
}

// Todas las fechas se muestran en hora de Colombia, sin importar la zona
// horaria del computador o celular desde el que se abra el panel.
//
// Excepción: las fechas de calendario escogidas en un selector de fecha
// (validez de una cotización, fecha de una cuenta de cobro, fin de
// garantía) se guardan como "AAAA-MM-DD" a las 00:00 UTC. En hora de
// Colombia eso es el día anterior a las 7 p. m., así que esas se muestran
// en UTC para que salga el mismo día que se escogió.
function isCalendarDate(d: Date): boolean {
  return (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  );
}

const dateFormatterBogota = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateFormatterUtc = new Intl.DateTimeFormat("es-CO", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(value: string): string {
  const d = new Date(value);
  return (isCalendarDate(d) ? dateFormatterUtc : dateFormatterBogota).format(d);
}

export function formatDateTime(value: string): string {
  return dateTimeFormatter.format(new Date(value));
}

// El backend agrupa por mes en hora de Colombia y devuelve el inicio del
// mes como "2026-08-01T00:00:00.000Z" para "agosto" (es la etiqueta del
// mes, no un instante real) — por eso se lee en UTC: en hora de Colombia
// esa medianoche UTC cae el 31 de julio y se mostraría como julio.
const monthLabelFormatter = new Intl.DateTimeFormat("es-CO", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatMonthLabel(value: string): string {
  const label = monthLabelFormatter.format(new Date(value));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const inputDateFormatterBogota = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * "AAAA-MM-DD" para un <input type="date">, con el mismo criterio que
 * formatDate(): una fecha de calendario se deja como está y un momento
 * real se pasa al día de Colombia (antes, después de las 7 p. m. salía el
 * día siguiente).
 */
export function toDateInputValue(value: string | Date): string {
  const d = new Date(value);
  return isCalendarDate(d) ? d.toISOString().slice(0, 10) : inputDateFormatterBogota.format(d);
}

/** Fecha de hoy en Colombia como "AAAA-MM-DD". */
export function todayDateInputValue(): string {
  return inputDateFormatterBogota.format(new Date());
}
