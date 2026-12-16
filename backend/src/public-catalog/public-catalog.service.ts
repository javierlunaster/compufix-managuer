import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

// Campos seguros para una vitrina pública sin login — nunca cost, location,
// minStock, internalCode ni supplierRefs (eso es información interna del
// taller, nunca se expone fuera de la sesión autenticada del personal).
// `inStock` es un booleano a propósito, no la cantidad exacta: no hace
// falta que cualquiera con el link sepa cuánto inventario real manejan.
const PUBLIC_PRODUCT_SELECT = {
  id: true,
  sku: true,
  description: true,
  salePrice: true,
  stock: true,
  warrantyMonths: true,
  category: { select: { id: true, name: true } },
  brand: { select: { id: true, name: true } },
  photos: { select: { id: true, fileUrl: true }, orderBy: { uploadedAt: "asc" as const } },
} satisfies Prisma.ProductSelect;

function toPublicProduct<T extends { stock: number }>({ stock, ...rest }: T) {
  return { ...rest, inStock: stock > 0 };
}

@Injectable()
export class PublicCatalogService {
  constructor(private prisma: PrismaService) {}

  async findAll(params: {
    search?: string;
    categoryId?: number;
    brandId?: number;
    page?: number;
    pageSize?: number;
  }) {
    const where: Prisma.ProductWhereInput = { status: "ACTIVE" };
    if (params.categoryId) {
      where.categoryId = params.categoryId;
    }
    if (params.brandId) {
      where.brandId = params.brandId;
    }
    if (params.search) {
      where.OR = [
        { description: { contains: params.search, mode: "insensitive" } },
        { sku: { contains: params.search, mode: "insensitive" } },
      ];
    }

    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? params.pageSize : 24;

    const total = await this.prisma.product.count({ where });

    // Disponibles primero, alfabético dentro de cada grupo — Prisma no
    // deja ordenar por una expresión derivada (stock > 0) directo en
    // `findMany`, así que se arma con SQL: primero los ids ya en el orden
    // y la página correctos, y después se trae el detalle completo con el
    // SELECT seguro de siempre, conservando ESE orden (un `findMany` con
    // `id IN (...)` no respeta el orden de la lista de ids que se le pasa).
    const conditions: Prisma.Sql[] = [Prisma.sql`"status" = 'ACTIVE'`];
    if (params.categoryId) {
      conditions.push(Prisma.sql`"categoryId" = ${params.categoryId}`);
    }
    if (params.brandId) {
      conditions.push(Prisma.sql`"brandId" = ${params.brandId}`);
    }
    if (params.search) {
      const term = `%${params.search}%`;
      conditions.push(Prisma.sql`("description" ILIKE ${term} OR "sku" ILIKE ${term})`);
    }

    const idRows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM products
      WHERE ${Prisma.join(conditions, " AND ")}
      ORDER BY (stock > 0) DESC, description ASC
      OFFSET ${(page - 1) * pageSize} LIMIT ${pageSize}
    `;
    const ids = idRows.map((r) => r.id);

    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: PUBLIC_PRODUCT_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const data = ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => r !== undefined);

    return { data: data.map(toPublicProduct), total, page, pageSize };
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findFirst({
      where: { id, status: "ACTIVE" },
      select: PUBLIC_PRODUCT_SELECT,
    });
    if (!product) {
      throw new NotFoundException("Producto no encontrado");
    }
    return toPublicProduct(product);
  }

  /**
   * Para los filtros del catálogo — solo categorías/marcas que de verdad
   * tienen al menos un producto activo, para no mostrar un filtro que
   * siempre devuelve "sin resultados".
   */
  async findFilters() {
    const [categories, brands] = await Promise.all([
      this.prisma.productCategory.findMany({
        where: { status: "ACTIVE", products: { some: { status: "ACTIVE" } } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      this.prisma.brand.findMany({
        where: { status: "ACTIVE", products: { some: { status: "ACTIVE" } } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return { categories, brands };
  }
}
