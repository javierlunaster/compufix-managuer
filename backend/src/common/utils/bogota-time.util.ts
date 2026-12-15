/**
 * Fechas de corte en hora de Colombia, sin depender de la zona horaria
 * del servidor. El servidor en Railway corre en UTC, así que un
 * `setHours(0, 0, 0, 0)` cortaba el día a las 7 p. m. de Colombia: una
 * venta de las 8 p. m. contaba como del día siguiente, y lo del último
 * día del mes después de las 7 p. m. caía en el mes siguiente.
 *
 * Colombia no usa horario de verano: es UTC-5 todo el año, así que un
 * desfase fijo es exacto.
 */
export const BUSINESS_TIME_ZONE = "America/Bogota";
const OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Año, mes (1-12) y día en Colombia para un instante dado. */
export function bogotaDateParts(date: Date = new Date()) {
  const local = new Date(date.getTime() - OFFSET_MS);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
  };
}

/** Instante en que empieza ese día (00:00) en Colombia. */
export function bogotaDayStart(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) + OFFSET_MS);
}

/** 00:00 de hoy en Colombia. */
export function startOfTodayBogota(now: Date = new Date()): Date {
  const { year, month, day } = bogotaDateParts(now);
  return bogotaDayStart(year, month, day);
}

/** 23:59:59.999 de hoy en Colombia. */
export function endOfTodayBogota(now: Date = new Date()): Date {
  return new Date(startOfTodayBogota(now).getTime() + DAY_MS - 1);
}

/** 00:00 del día 1 del mes actual en Colombia. */
export function startOfMonthBogota(now: Date = new Date()): Date {
  const { year, month } = bogotaDateParts(now);
  return bogotaDayStart(year, month, 1);
}

/** Rango [inicio, fin) de un mes en Colombia. */
export function bogotaMonthRange(year: number, month: number): { start: Date; end: Date } {
  return {
    start: bogotaDayStart(year, month, 1),
    end: bogotaDayStart(year, month + 1, 1),
  };
}

/** "AAAA-MM-DD" del día en Colombia. */
export function bogotaDateKey(date: Date): string {
  const { year, month, day } = bogotaDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
