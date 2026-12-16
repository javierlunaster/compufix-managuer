import { Injectable, NotFoundException } from "@nestjs/common";
import { InventoryMovementType, PaymentStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { InventoryMovementsService } from "../inventory/inventory-movements.service";
import { CashService } from "../cash/cash.service";
import { CreatePurchaseDto } from "./dto/create-purchase.dto";
import { UpdatePurchasePaymentStatusDto } from "./dto/update-purchase-payment-status.dto";

@Injectable()
export class PurchasesService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private movements: InventoryMovementsService,
    private cash: CashService,
  ) {}

  /**
   * Registra una compra y actualiza el inventario en la misma operación
   * (sección 13 del brief: "la compra debe actualizar automáticamente el
   * inventario"). Cada ítem genera un InventoryMovement tipo PURCHASE que
   * aumenta el stock, y además actualiza `Product.cost` al costo de esta
   * compra ("último costo" — es el método de costeo más simple; no se
   * implementa costo promedio ponderado en este MVP, ver nota en el
   * README). Todo dentro de una sola transacción.
   */
  async create(dto: CreatePurchaseDto, actingUserId: number) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: dto.supplierId },
    });
    if (!supplier) {
      throw new NotFoundException("El proveedor indicado no existe");
    }

    for (const item of dto.items) {
      const product = await this.prisma.product.findUnique({
        where: { id: item.productId },
      });
      if (!product) {
        throw new NotFoundException(`Producto ${item.productId} no encontrado`);
      }
    }

    const subtotal = dto.items.reduce((sum, i) => sum + i.unitCost * i.quantity, 0);
    const total = subtotal + (dto.tax ?? 0) + (dto.shipping ?? 0);

    const purchase = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: {
          supplierId: dto.supplierId,
          date: dto.date ? new Date(dto.date) : new Date(),
          invoiceNumber: dto.invoiceNumber,
          subtotal,
          tax: dto.tax ?? 0,
          shipping: dto.shipping ?? 0,
          total,
          paymentMethod: dto.paymentMethod,
          paymentStatus: dto.paymentStatus ?? "PENDING",
          notes: dto.notes,
        },
      });

      // Solo genera egreso de caja si la compra queda pagada de una vez —
      // si queda PENDING/PARTIAL (a crédito con el proveedor), no ha salido
      // dinero real todavía (ver CashService.recordExpenseIfRegisterOpen).
      if (created.paymentStatus === "PAID") {
        await this.cash.recordExpenseIfRegisterOpen(tx, {
          category: "Compras",
          amount: total,
          purchaseId: created.id,
          paymentMethod: created.paymentMethod,
          userId: actingUserId,
          description: `Compra a ${supplier.name} #${created.id}`,
        });
      }

      for (const item of dto.items) {
        await tx.purchaseItem.create({
          data: {
            purchaseId: created.id,
            productId: item.productId,
            quantity: item.quantity,
            unitCost: item.unitCost,
            subtotal: item.unitCost * item.quantity,
          },
        });

        await this.movements.applyMovement(tx, {
          productId: item.productId,
          type: InventoryMovementType.PURCHASE,
          quantity: item.quantity, // entra al inventario
          unitCost: item.unitCost,
          purchaseId: created.id,
          userId: actingUserId,
          notes: `Compra a ${supplier.name}`,
        });

        // Costeo por "último costo": el precio de esta compra se vuelve el
        // costo vigente del producto para valorizaciones futuras.
        await tx.product.update({
          where: { id: item.productId },
          data: { cost: item.unitCost },
        });
      }

      return created;
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "Purchase",
      entityId: purchase.id,
      newValue: { supplierId: dto.supplierId, total },
    });

    return this.findOne(purchase.id);
  }

  async findAll(params: { supplierId?: number; paymentStatus?: PaymentStatus }) {
    const where: Prisma.PurchaseWhereInput = { status: "ACTIVE" };
    if (params.supplierId) {
      where.supplierId = params.supplierId;
    }
    if (params.paymentStatus) {
      where.paymentStatus = params.paymentStatus;
    }

    return this.prisma.purchase.findMany({
      where,
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: { date: "desc" },
      take: 100,
    });
  }

  async findOne(id: number) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: {
        supplier: true,
        items: {
          include: { product: { select: { id: true, sku: true, description: true } } },
        },
      },
    });
    if (!purchase) {
      throw new NotFoundException("Compra no encontrada");
    }
    return purchase;
  }

  async updatePaymentStatus(
    id: number,
    dto: UpdatePurchasePaymentStatusDto,
    actingUserId: number,
  ) {
    const existing = await this.findOne(id);
    const wasPaid = existing.paymentStatus === "PAID";
    const willBePaid = dto.paymentStatus === "PAID";

    const purchase = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.purchase.update({
        where: { id },
        data: { paymentStatus: dto.paymentStatus },
      });

      // Solo dispara el movimiento de caja en la transición: de no-pagada a
      // pagada genera el egreso (el dinero sale ahora), de pagada a
      // no-pagada lo reversa (se corrigió el estado, no salió el dinero) —
      // si ya estaba PAID y sigue PAID, o ya estaba pendiente y sigue
      // pendiente, no hay nada que hacer.
      if (!wasPaid && willBePaid) {
        await this.cash.recordExpenseIfRegisterOpen(tx, {
          category: "Compras",
          amount: Number(updated.total),
          purchaseId: id,
          paymentMethod: updated.paymentMethod,
          userId: actingUserId,
          description: `Compra #${id} marcada como pagada`,
        });
      } else if (wasPaid && !willBePaid) {
        await this.cash.reversePurchaseExpenseIfStillOpen(tx, {
          purchaseId: id,
          amount: Number(updated.total),
          userId: actingUserId,
          description: `Compra #${id} corregida a ${dto.paymentStatus}`,
        });
      }

      return updated;
    });

    await this.audit.log({
      userId: actingUserId,
      action: "UPDATE_PAYMENT_STATUS",
      entityType: "Purchase",
      entityId: id,
      newValue: { paymentStatus: dto.paymentStatus },
    });

    return purchase;
  }

  /**
   * Anula una compra: revierte el stock que había entrado (cada ítem, con
   * un movimiento RETURN de cantidad negativa) y, si ya estaba PAID, el
   * egreso de caja correspondiente — mismo criterio que SalesService.cancel.
   * Nunca se borra (Regla 1): queda como INACTIVE, visible en el
   * histórico. No revierte Product.cost (quedó en el costo de esta
   * compra, "último costo" — ver create()): recalcularlo exigiría guardar
   * el costo anterior de cada producto, un cambio de modelo que no se hizo
   * en esta fase, igual que la simplificación ya documentada ahí.
   */
  async cancel(id: number, actingUserId: number) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!purchase) {
      throw new NotFoundException("Compra no encontrada");
    }
    if (purchase.status === "INACTIVE") {
      throw new NotFoundException("Esta compra ya está cancelada");
    }

    await this.prisma.$transaction(async (tx) => {
      for (const item of purchase.items) {
        await this.movements.applyMovement(tx, {
          productId: item.productId,
          type: InventoryMovementType.RETURN,
          quantity: -item.quantity, // revierte lo que había entrado
          purchaseId: id,
          userId: actingUserId,
          notes: "Reversión: compra cancelada",
        });
      }

      // Solo si ya estaba PAID salió dinero real de caja — si seguía
      // PENDING/PARTIAL, no hay ningún egreso que revertir.
      if (purchase.paymentStatus === "PAID") {
        await this.cash.reversePurchaseExpenseIfStillOpen(tx, {
          purchaseId: id,
          amount: Number(purchase.total),
          userId: actingUserId,
          description: `Reversión: compra #${id} cancelada`,
        });
      }

      await tx.purchase.update({ where: { id }, data: { status: "INACTIVE" } });
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CANCEL",
      entityType: "Purchase",
      entityId: id,
      previousValue: { status: purchase.status, paymentStatus: purchase.paymentStatus },
    });

    return this.findOne(id);
  }
}
