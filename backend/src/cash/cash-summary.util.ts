/**
 * Resumen de una caja por método de pago. Se usa al cerrar (para el
 * esperado del arqueo) y para mostrar la caja abierta.
 *
 * Solo el efectivo pasa por el cajón: lo que entra por Nequi, Bancolombia,
 * transferencia o tarjeta queda en el resumen, pero no en el esperado.
 * Un movimiento sin método (anterior a este cambio y que la migración no
 * pudo completar) se cuenta como efectivo, igual que antes.
 *
 * Sin dependencias de Prisma a propósito, para poder probarlo solo.
 */
export type MovementForSummary = {
  type: "INCOME" | "EXPENSE" | string;
  amount: unknown;
  paymentMethod?: string | null;
};

export type MethodTotals = { method: string; income: number; expense: number; net: number };

export type CashSummary = {
  openingAmount: number;
  byMethod: MethodTotals[];
  cashIncome: number;
  cashExpense: number;
  otherIncome: number;
  otherExpense: number;
  /** Lo que debería haber en el cajón: apertura + efectivo que entró − efectivo que salió. */
  expectedCash: number;
};

const METHOD_ORDER = ["CASH", "NEQUI", "BANCOLOMBIA", "TRANSFER", "CARD", "OTHER"];

export function summarizeMovements(
  openingAmount: number,
  movements: MovementForSummary[],
): CashSummary {
  const totals = new Map<string, { income: number; expense: number }>();
  for (const m of movements) {
    const method = m.paymentMethod ?? "CASH";
    const amount = Number(m.amount);
    if (!Number.isFinite(amount)) continue;
    const bucket = totals.get(method) ?? { income: 0, expense: 0 };
    if (m.type === "INCOME") bucket.income += amount;
    else if (m.type === "EXPENSE") bucket.expense += amount;
    totals.set(method, bucket);
  }

  const byMethod = Array.from(totals.entries())
    .map(([method, t]) => ({ method, income: t.income, expense: t.expense, net: t.income - t.expense }))
    .sort((a, b) => {
      const ia = METHOD_ORDER.indexOf(a.method);
      const ib = METHOD_ORDER.indexOf(b.method);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  const cash = totals.get("CASH") ?? { income: 0, expense: 0 };
  let otherIncome = 0;
  let otherExpense = 0;
  for (const [method, t] of totals) {
    if (method === "CASH") continue;
    otherIncome += t.income;
    otherExpense += t.expense;
  }

  return {
    openingAmount,
    byMethod,
    cashIncome: cash.income,
    cashExpense: cash.expense,
    otherIncome,
    otherExpense,
    expectedCash: openingAmount + cash.income - cash.expense,
  };
}
