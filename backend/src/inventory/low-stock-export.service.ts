import { Injectable } from "@nestjs/common";
import * as XLSX from "xlsx";
import { PrismaService } from "../prisma/prisma.service";

// Archivo Excel con los productos activos en stock bajo, según el mínimo
// que cada producto tiene en el panel (stock <= minStock). Se separa en dos
// hojas: "Agotados" (stock 0 o menos) y "En el mínimo" (stock por encima de
// 0 pero igual o por debajo del mínimo). Es la misma regla del filtro
// "Solo stock bajo" de la página de Inventario, pero sin el límite de 200
// filas de la lista.
@Injectable()
export class LowStockExportService {
  constructor(private prisma: PrismaService) {}

  async generate(): Promise<{ buffer: Buffer; filename: string }> {
    const products = await this.prisma.product.findMany({
      where: { status: "ACTIVE" },
      include: { category: true, brand: true },
      orderBy: [{ category: { name: "asc" } }, { description: "asc" }],
    });

    const low = products.filter((p) => p.stock <= p.minStock);
    const soldOut = low.filter((p) => p.stock <= 0);
    const atOrBelowMinimum = low.filter((p) => p.stock > 0);

    const header = [
      "SKU",
      "Código interno",
      "Descripción",
      "Categoría",
      "Marca",
      "Ubicación",
      "Stock actual",
      "Stock mínimo",
      "Costo",
      "Precio de venta",
    ];

    const toRow = (p: (typeof products)[number]) => [
      p.sku,
      p.internalCode ?? "",
      p.description,
      p.category?.name ?? "",
      p.brand?.name ?? "",
      p.location ?? "",
      p.stock,
      p.minStock,
      Number(p.cost),
      Number(p.salePrice),
    ];

    const widths = [14, 16, 50, 22, 14, 14, 12, 12, 12, 14].map((wch) => ({ wch }));

    const buildSheet = (rows: (typeof products)[number][], emptyText: string) => {
      const data = rows.length > 0 ? rows.map(toRow) : [[emptyText]];
      const sheet = XLSX.utils.aoa_to_sheet([header, ...data]);
      sheet["!cols"] = widths;
      return sheet;
    };

    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
    }).format(new Date()); // AAAA-MM-DD

    const summary = XLSX.utils.aoa_to_sheet([
      ["Informe de stock bajo"],
      ["Fecha", today],
      ["Regla", "Stock actual igual o menor al stock mínimo del producto"],
      [],
      ["Agotados", soldOut.length],
      ["En el mínimo o por debajo", atOrBelowMinimum.length],
      ["Total", low.length],
    ]);
    summary["!cols"] = [{ wch: 28 }, { wch: 60 }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, summary, "Resumen");
    XLSX.utils.book_append_sheet(workbook, buildSheet(soldOut, "Sin productos agotados"), "Agotados");
    XLSX.utils.book_append_sheet(
      workbook,
      buildSheet(atOrBelowMinimum, "Sin productos en el mínimo"),
      "En el mínimo",
    );

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return { buffer, filename: `stock-bajo-${today}.xlsx` };
  }
}
