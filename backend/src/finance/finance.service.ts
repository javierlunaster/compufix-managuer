import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { bogotaMonthRange } from "../common/utils/bogota-time.util";

type SourceRow = {
  day: Date;
  source: "payments" | "sales" | "other_income" | "cash_expenses" | "purchases";
  kind: "income" | "expense";
  amount: string;
  method: string | null;
};

const PAYMENT_METHODS = ["CASH", "NEQUI", "BANCOLOMBIA", "TRANSFER", "CARD", "OTHER"] as const;

@Injectable()
export class FinanceService {
  constructor(private prisma: PrismaService) {}

  /**
   * Ingresos y egresos diarios de un mes completo, con desglose por fuente.
   *
   * Cuidado deliberado para no duplicar ingresos: un pago (Payment) o una
   * venta (Sale) que se registra con una caja abierta genera un
   * CashMovement espejo (payments.service.ts / sales.service.ts, "mejor
   * esfuerzo") — sumar Payment.amount/Sale.total Y todos los CashMovement
   * de tipo INCOME al mismo tiempo contaría ese dinero dos veces. Por eso
   * los movimientos de caja de ingreso solo se cuentan aquí cuando NO
   * tienen un pago NI una venta asociada (paymentId IS NULL AND saleId IS
   * NULL) — es decir, solo los ingresos manuales que alguien registró
   * directo en Caja sin pasar por un pago o una venta. Lo mismo aplica a
   * los egresos con una compra asociada (purchaseId IS NOT NULL): esos ya
   * se cuentan directo de la tabla `purchases` cuando queda PAID (ver
   * CashService.recordExpenseIfRegisterOpen en PurchasesService). Mismo
   * criterio para reversiones: si una venta se cancela o una compra se
   * corrige de PAID a pendiente, se revierte con un CashMovement marcado
   * con ese mismo saleId/purchaseId (ver
   * CashService.reverseSaleIncomeIfStillOpen /
   * reversePurchaseExpenseIfStillOpen) — no es un ingreso/gasto real, solo
   * corrige el arqueo de caja, así que también se excluye aquí (la venta
   * cancelada y la compra corregida ya quedan fuera del conteo directo por
   * su propio status/paymentStatus).
   *
   * Una venta con saldo pendiente (ver Sale.paidAmount) se cuenta por su
   * `total` COMPLETO en la fecha de la venta — igual que las compras de
   * arriba, es una simplificación deliberada (contar la venta como
   * ingreso del día en que se hizo, no repartida entre el día de la venta
   * y el día en que se termina de cobrar). Por eso la consulta de
   * `payments` excluye las filas con `saleId` (los abonos a una venta): ya
   * están contados de una vez por el total de la venta, sumarlos aquí
   * también los contaría dos veces. Los pagos de órdenes de reparación
   * (repairOrderId) SÍ se cuentan aquí tal cual, porque RepairOrder no se
   * suma nunca por su total — ahí cada abono es la única fuente de
   * ingreso real, exactamente lo que se quiere medir día a día.
   */
  async getDailyBreakdown(year: number, month: number) {
    if (month < 1 || month > 12) {
      throw new BadRequestException("El mes debe estar entre 1 y 12");
    }

    // Mes y días en hora de Colombia (ver bogota-time.util.ts): antes el
    // corte era a medianoche UTC, o sea a las 7 p. m. de Colombia.
    const { start, end } = bogotaMonthRange(year, month);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const rows = await this.prisma.$queryRaw<SourceRow[]>`
      SELECT date_trunc('day', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS day, 'payments' AS source, 'income' AS kind, amount::text AS amount, method::text AS method
        FROM payments WHERE "saleId" IS NULL AND date >= ${start} AND date < ${end}
      UNION ALL
      SELECT date_trunc('day', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS day, 'sales' AS source, 'income' AS kind, total::text AS amount, "paymentMethod"::text AS method
        FROM sales WHERE status = 'ACTIVE' AND date >= ${start} AND date < ${end}
      UNION ALL
      SELECT date_trunc('day', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS day, 'other_income' AS source, 'income' AS kind, amount::text AS amount, "paymentMethod"::text AS method
        FROM cash_movements WHERE type = 'INCOME' AND "paymentId" IS NULL AND "saleId" IS NULL AND "purchaseId" IS NULL AND date >= ${start} AND date < ${end}
      UNION ALL
      SELECT date_trunc('day', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS day, 'cash_expenses' AS source, 'expense' AS kind, amount::text AS amount, "paymentMethod"::text AS method
        FROM cash_movements WHERE type = 'EXPENSE' AND "saleId" IS NULL AND "purchaseId" IS NULL AND date >= ${start} AND date < ${end}
      UNION ALL
      SELECT date_trunc('day', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS day, 'purchases' AS source, 'expense' AS kind, total::text AS amount, NULL AS method
        FROM purchases WHERE status = 'ACTIVE' AND date >= ${start} AND date < ${end}
    `;

    // Se arranca con todos los días del mes en cero — así el gráfico
    // muestra el mes completo, no solo los días en que hubo movimiento.
    const dailyMap = new Map<string, { income: number; expenses: number }>();
    for (let d = 1; d <= daysInMonth; d++) {
      const key = new Date(Date.UTC(year, month - 1, d)).toISOString().slice(0, 10);
      dailyMap.set(key, { income: 0, expenses: 0 });
    }

    const breakdown = { payments: 0, sales: 0, otherIncome: 0, cashExpenses: 0, purchases: 0 };
    // Todos arrancan en 0, no solo los métodos que tuvieron movimiento este
    // mes — así el desglose siempre muestra las mismas filas (Efectivo,
    // Nequi, etc.), aunque alguna quede en cero.
    const incomeByMethod = new Map<string, number>(PAYMENT_METHODS.map((m) => [m, 0]));

    for (const row of rows) {
      const key = row.day.toISOString().slice(0, 10);
      const amount = Number(row.amount);
      const bucket = dailyMap.get(key);
      if (bucket) {
        if (row.kind === "income") bucket.income += amount;
        else bucket.expenses += amount;
      }

      if (row.source === "payments") breakdown.payments += amount;
      else if (row.source === "sales") breakdown.sales += amount;
      else if (row.source === "other_income") breakdown.otherIncome += amount;
      else if (row.source === "cash_expenses") breakdown.cashExpenses += amount;
      else if (row.source === "purchases") breakdown.purchases += amount;

      // Un pago/venta sin método registrado (anterior a que paymentMethod
      // existiera, o nunca se guardó) se cuenta como efectivo — mismo
      // criterio que summarizeMovements en Caja.
      if (row.kind === "income") {
        const method = row.method ?? "CASH";
        incomeByMethod.set(method, (incomeByMethod.get(method) ?? 0) + amount);
      }
    }

    const daily = Array.from(dailyMap.entries()).map(([date, v]) => ({
      date,
      income: v.income,
      expenses: v.expenses,
      net: v.income - v.expenses,
    }));

    const totalIncome = breakdown.payments + breakdown.sales + breakdown.otherIncome;
    const totalExpenses = breakdown.cashExpenses + breakdown.purchases;

    return {
      daily,
      summary: {
        totalIncome,
        totalExpenses,
        netProfit: totalIncome - totalExpenses,
        incomeBreakdown: {
          payments: breakdown.payments,
          sales: breakdown.sales,
          otherIncome: breakdown.otherIncome,
        },
        expenseBreakdown: {
          cashExpenses: breakdown.cashExpenses,
          purchases: breakdown.purchases,
        },
        incomeByMethod: PAYMENT_METHODS.map((method) => ({
          method,
          amount: incomeByMethod.get(method) ?? 0,
        })),
      },
    };
  }

  /**
   * Años con al menos un movimiento real (en cualquiera de las 4 fuentes
   * que alimentan el desglose diario) — antes el selector de año mostraba
   * siempre los últimos 5 a partir de hoy, aunque el negocio llevara menos
   * tiempo operando y la mayoría no tuviera ningún dato. Si no hay NADA
   * todavía, se devuelve al menos el año actual para que el selector nunca
   * quede vacío.
   */
  async getAvailableYears(): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<{ year: number }[]>`
      SELECT DISTINCT EXTRACT(YEAR FROM date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota')::int AS year
      FROM (
        SELECT date FROM payments
        UNION ALL
        SELECT date FROM sales WHERE status = 'ACTIVE'
        UNION ALL
        SELECT date FROM cash_movements
        UNION ALL
        SELECT date FROM purchases WHERE status = 'ACTIVE'
      ) all_dates
      ORDER BY year DESC
    `;
    const years = rows.map((r) => r.year);
    return years.length > 0 ? years : [new Date().getFullYear()];
  }
}
