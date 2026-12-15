import { Injectable } from "@nestjs/common";
import * as XLSX from "xlsx";
import { InventoryMovementType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

export type TurnoverClassification = "ALTA" | "MEDIA" | "BAJA" | "SIN_MOVIMIENTO";
export type TurnoverPriority = "REABASTECER" | "REVISAR_SIN_MOVIMIENTO" | null;

export type TurnoverRow = {
  productId: number;
  sku: string;
  description: string;
  category: string;
  brand: string | null;
  stock: number;
  minStock: number;
  inventoryValue: number;
  unitsOut: number;
  avgDailyOut: number;
  daysOfStockRemaining: number | null;
  classification: TurnoverClassification;
  priority: TurnoverPriority;
  suggestedOrderQty: number | null;
};

export type TurnoverGroupRow = {
  name: string;
  productCount: number;
  unitsOut: number;
  inventoryValue: number;
  altaCount: number;
};

export type MonthlyUnits = { month: string; unitsOut: number };

// Movimientos que de verdad representan demanda del cliente (se vendió o
// se usó en un trabajo) — no cuentan como "rotación" un ajuste de
// inventario, una pérdida, una transferencia ni una reposición por
// garantía: esas no las dispara un cliente pidiendo el producto.
const DEMAND_MOVEMENT_TYPES = [
  InventoryMovementType.SALE,
  InventoryMovementType.USED_IN_REPAIR,
  InventoryMovementType.USED_IN_SERVICE_JOB,
];

// Para la sugerencia de cantidad a pedir: cuántos días de stock se busca
// cubrir con la próxima compra. Fijo por ahora (no configurable por
// producto) — igual criterio de simplicidad que el resto del informe.
const REORDER_COVERAGE_DAYS = 30;

const CLASSIFICATION_LABELS: Record<TurnoverClassification, string> = {
  ALTA: "Alta",
  MEDIA: "Media",
  BAJA: "Baja",
  SIN_MOVIMIENTO: "Sin movimiento",
};

const PRIORITY_LABELS: Record<Exclude<TurnoverPriority, null>, string> = {
  REABASTECER: "Reabastecer pronto",
  REVISAR_SIN_MOVIMIENTO: "Revisar — sin movimiento",
};

/**
 * Informe de rotación de inventario (apoya decisiones de compra: qué
 * reabastecer primero, cuánto pedir, en qué categoría/marca enfocar el
 * presupuesto y qué producto ya no vale la pena mantener en stock). La
 * clasificación Alta/Media/Baja es relativa al propio catálogo del
 * taller en el periodo consultado (terciles sobre los productos que sí
 * tuvieron movimiento) — un umbral fijo como "más de 10 unidades" no
 * tendría sentido igual para un cable de $5.000 que para una tarjeta
 * madre de $500.000.
 */
@Injectable()
export class TurnoverReportService {
  constructor(private prisma: PrismaService) {}

  private async computeRows(days: number): Promise<TurnoverRow[]> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const [products, movementSums] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: "ACTIVE" },
        include: { category: true, brand: true },
      }),
      this.prisma.inventoryMovement.groupBy({
        by: ["productId"],
        where: {
          type: { in: DEMAND_MOVEMENT_TYPES },
          quantity: { lt: 0 }, // solo lo que salió del inventario, no reversiones
          createdAt: { gte: cutoff },
        },
        _sum: { quantity: true },
      }),
    ]);

    const unitsOutByProduct = new Map<number, number>();
    for (const m of movementSums) {
      unitsOutByProduct.set(m.productId, Math.abs(m._sum.quantity ?? 0));
    }

    const withMovement = products
      .map((p) => ({ id: p.id, unitsOut: unitsOutByProduct.get(p.id) ?? 0 }))
      .filter((p) => p.unitsOut > 0)
      .sort((a, b) => b.unitsOut - a.unitsOut);

    const third = Math.ceil(withMovement.length / 3);
    const classificationById = new Map<number, TurnoverClassification>();
    withMovement.forEach((p, index) => {
      classificationById.set(
        p.id,
        index < third ? "ALTA" : index < third * 2 ? "MEDIA" : "BAJA",
      );
    });

    return products.map((p) => {
      const unitsOut = unitsOutByProduct.get(p.id) ?? 0;
      const classification = classificationById.get(p.id) ?? "SIN_MOVIMIENTO";
      const avgDailyOut = unitsOut / days;
      // null = sin consumo en el periodo, no se puede estimar cuánto
      // dura el stock actual (no es "infinito días", es "no sabemos").
      const daysOfStockRemaining = avgDailyOut > 0 ? p.stock / avgDailyOut : null;

      let priority: TurnoverPriority = null;
      if (classification === "ALTA" && p.stock <= p.minStock) {
        priority = "REABASTECER";
      } else if (classification === "SIN_MOVIMIENTO" && p.stock > 0) {
        priority = "REVISAR_SIN_MOVIMIENTO";
      }

      // Cuánto pedir para cubrir REORDER_COVERAGE_DAYS de demanda a partir
      // del stock que ya hay — sin consumo en el periodo no hay señal de
      // demanda con la que sugerir nada (null, no 0: "no sabemos" es
      // distinto de "no hace falta pedir").
      const suggestedOrderQty =
        avgDailyOut > 0
          ? Math.max(0, Math.ceil(avgDailyOut * REORDER_COVERAGE_DAYS) - p.stock)
          : null;

      return {
        productId: p.id,
        sku: p.sku,
        description: p.description,
        category: p.category?.name ?? "",
        brand: p.brand?.name ?? null,
        stock: p.stock,
        minStock: p.minStock,
        inventoryValue: p.stock * Number(p.cost),
        unitsOut,
        avgDailyOut: Math.round(avgDailyOut * 100) / 100,
        daysOfStockRemaining:
          daysOfStockRemaining !== null ? Math.round(daysOfStockRemaining) : null,
        classification,
        priority,
        suggestedOrderQty,
      };
    });
  }

  /**
   * Agrupa las filas ya calculadas por categoría o por marca — para
   * decidir en qué línea de producto enfocar el presupuesto de compras,
   * no solo producto por producto. `keyFn` que devuelve null (ej. un
   * producto sin marca) cae en "Sin marca"/"Sin categoría".
   */
  private groupRows(
    rows: TurnoverRow[],
    keyFn: (r: TurnoverRow) => string | null,
    fallbackLabel: string,
  ): TurnoverGroupRow[] {
    const groups = new Map<string, TurnoverGroupRow>();
    for (const r of rows) {
      const name = keyFn(r) || fallbackLabel;
      const existing = groups.get(name) ?? {
        name,
        productCount: 0,
        unitsOut: 0,
        inventoryValue: 0,
        altaCount: 0,
      };
      existing.productCount += 1;
      existing.unitsOut += r.unitsOut;
      existing.inventoryValue += r.inventoryValue;
      if (r.classification === "ALTA") existing.altaCount += 1;
      groups.set(name, existing);
    }
    return Array.from(groups.values()).sort((a, b) => b.unitsOut - a.unitsOut);
  }

  async getReport(days: number) {
    const rows = await this.computeRows(days);
    rows.sort((a, b) => b.unitsOut - a.unitsOut);

    const sinMovimiento = rows.filter((r) => r.classification === "SIN_MOVIMIENTO");

    return {
      days,
      generatedAt: new Date().toISOString(),
      summary: {
        alta: rows.filter((r) => r.classification === "ALTA").length,
        media: rows.filter((r) => r.classification === "MEDIA").length,
        baja: rows.filter((r) => r.classification === "BAJA").length,
        sinMovimiento: sinMovimiento.length,
        // Dinero inmovilizado en productos que no se movieron en el
        // periodo — la cifra que justifica revisar precio/descontinuar.
        valorInmovilizado: sinMovimiento.reduce((sum, r) => sum + r.inventoryValue, 0),
      },
      top: rows.slice(0, 10).map((r) => ({ description: r.description, unitsOut: r.unitsOut })),
      byCategory: this.groupRows(rows, (r) => r.category, "Sin categoría"),
      byBrand: this.groupRows(rows, (r) => r.brand, "Sin marca"),
      products: rows,
    };
  }

  /**
   * Tendencia mensual de un producto — ¿su rotación va subiendo o
   * bajando? A diferencia de otros gráficos por mes de este sistema (ver
   * DashboardService), sí se rellenan con 0 los meses sin movimiento: un
   * único punto flotando entre huecos se lee como "faltan datos", no
   * como "ese mes no se vendió nada", y acá la distinción importa para
   * leer bien la tendencia.
   */
  async getProductTrend(productId: number, months: number): Promise<MonthlyUnits[]> {
    const rows = await this.prisma.$queryRaw<{ month: Date; total: bigint }[]>`
      SELECT date_trunc('month', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Bogota') AS month, COALESCE(SUM(-quantity), 0)::bigint AS total
      FROM inventory_movements
      WHERE "productId" = ${productId}
        AND type IN ('SALE', 'USED_IN_REPAIR', 'USED_IN_SERVICE_JOB')
        AND quantity < 0
        AND "createdAt" >= now() - (${months}::int || ' months')::interval
      GROUP BY month
      ORDER BY month ASC
    `;

    const byMonth = new Map<string, number>();
    for (const r of rows) {
      byMonth.set(r.month.toISOString().slice(0, 7), Number(r.total));
    }

    const result: MonthlyUnits[] = [];
    const cursor = new Date();
    cursor.setDate(1);
    cursor.setMonth(cursor.getMonth() - (months - 1));
    for (let i = 0; i < months; i++) {
      const key = cursor.toISOString().slice(0, 7);
      result.push({ month: `${key}-01T00:00:00.000Z`, unitsOut: byMonth.get(key) ?? 0 });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return result;
  }

  async exportExcel(days: number): Promise<{ buffer: Buffer; filename: string }> {
    const rows = await this.computeRows(days);
    rows.sort((a, b) => b.unitsOut - a.unitsOut);

    const header = [
      "SKU",
      "Descripción",
      "Categoría",
      "Marca",
      "Stock actual",
      "Stock mínimo",
      "Valor en inventario",
      "Unidades movidas",
      "Promedio diario",
      "Días de stock restante",
      "Rotación",
      "Prioridad",
      "Sugerido pedir",
    ];

    const toRow = (r: TurnoverRow) => [
      r.sku,
      r.description,
      r.category,
      r.brand ?? "",
      r.stock,
      r.minStock,
      r.inventoryValue,
      r.unitsOut,
      r.avgDailyOut,
      r.daysOfStockRemaining ?? "",
      CLASSIFICATION_LABELS[r.classification],
      r.priority ? PRIORITY_LABELS[r.priority] : "",
      r.suggestedOrderQty ?? "",
    ];

    const detailSheet = XLSX.utils.aoa_to_sheet([header, ...rows.map(toRow)]);
    detailSheet["!cols"] = [14, 50, 22, 14, 12, 12, 16, 14, 14, 18, 12, 24, 14].map((wch) => ({
      wch,
    }));

    const groupHeader = ["Nombre", "Productos", "Unidades movidas", "Valor en inventario", "Alta rotación"];
    const toGroupRow = (g: TurnoverGroupRow) => [
      g.name,
      g.productCount,
      g.unitsOut,
      g.inventoryValue,
      g.altaCount,
    ];
    const categorySheet = XLSX.utils.aoa_to_sheet([
      groupHeader,
      ...this.groupRows(rows, (r) => r.category, "Sin categoría").map(toGroupRow),
    ]);
    categorySheet["!cols"] = [28, 12, 16, 18, 14].map((wch) => ({ wch }));
    const brandSheet = XLSX.utils.aoa_to_sheet([
      groupHeader,
      ...this.groupRows(rows, (r) => r.brand, "Sin marca").map(toGroupRow),
    ]);
    brandSheet["!cols"] = [28, 12, 16, 18, 14].map((wch) => ({ wch }));

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(
      new Date(),
    );

    const sinMovimiento = rows.filter((r) => r.classification === "SIN_MOVIMIENTO");
    const summarySheet = XLSX.utils.aoa_to_sheet([
      ["Informe de rotación de inventario"],
      ["Fecha", today],
      ["Periodo analizado", `Últimos ${days} días`],
      [
        "Regla",
        "Rotación = unidades vendidas + usadas en reparaciones + usadas en servicios externos",
      ],
      ["Sugerido pedir", `Para cubrir ${REORDER_COVERAGE_DAYS} días de demanda al ritmo actual`],
      [],
      ["Alta rotación", rows.filter((r) => r.classification === "ALTA").length],
      ["Rotación media", rows.filter((r) => r.classification === "MEDIA").length],
      ["Baja rotación", rows.filter((r) => r.classification === "BAJA").length],
      ["Sin movimiento", sinMovimiento.length],
      ["Valor inmovilizado (sin movimiento)", sinMovimiento.reduce((s, r) => s + r.inventoryValue, 0)],
    ]);
    summarySheet["!cols"] = [{ wch: 36 }, { wch: 60 }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, summarySheet, "Resumen");
    XLSX.utils.book_append_sheet(workbook, detailSheet, "Detalle");
    XLSX.utils.book_append_sheet(workbook, categorySheet, "Por categoría");
    XLSX.utils.book_append_sheet(workbook, brandSheet, "Por marca");

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return { buffer, filename: `rotacion-inventario-${days}d-${today}.xlsx` };
  }
}
