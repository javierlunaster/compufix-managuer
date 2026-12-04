import { Injectable, NotFoundException } from "@nestjs/common";
import { InventoryMovementType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { InventoryMovementsService } from "../inventory/inventory-movements.service";
import { CreateServiceJobPartDto } from "./dto/create-service-job-part.dto";

const PART_INCLUDE = {
  product: { select: { id: true, sku: true, description: true } },
} as const;

/**
 * Repuestos del inventario usados en un servicio externo — mismo criterio
 * que RepairPartsService para una orden de reparación: descuenta stock vía
 * InventoryMovement (nunca edita Product.stock directo) y deja el consumo
 * registrado en el propio servicio (ver ServiceJobPart en el schema). No
 * toca ServiceJob.chargedAmount: lo que se le cobra al cliente lo siguen
 * definiendo las filas de ServiceJobItem, igual que antes de esta función
 * — este registro es solo trazabilidad de inventario.
 */
@Injectable()
export class ServiceJobPartsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private movements: InventoryMovementsService,
  ) {}

  private async ensureJobExists(serviceJobId: number) {
    const job = await this.prisma.serviceJob.findUnique({ where: { id: serviceJobId } });
    if (!job) {
      throw new NotFoundException("Servicio externo no encontrado");
    }
    return job;
  }

  async create(serviceJobId: number, dto: CreateServiceJobPartDto, actingUserId: number) {
    await this.ensureJobExists(serviceJobId);

    const product = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!product) {
      throw new NotFoundException("Producto no encontrado");
    }

    const part = await this.prisma.$transaction(async (tx) => {
      await this.movements.applyMovement(tx, {
        productId: product.id,
        type: InventoryMovementType.USED_IN_SERVICE_JOB,
        quantity: -dto.quantity, // sale del inventario
        unitCost: Number(product.cost),
        serviceJobId,
        userId: actingUserId,
        notes: "Usado en servicio externo",
      });

      return tx.serviceJobPart.create({
        data: {
          serviceJobId,
          productId: product.id,
          quantity: dto.quantity,
          unitCost: product.cost,
        },
        include: PART_INCLUDE,
      });
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "ServiceJobPart",
      entityId: part.id,
      newValue: { serviceJobId, productId: dto.productId, quantity: dto.quantity },
    });

    return part;
  }

  findAllForJob(serviceJobId: number) {
    return this.prisma.serviceJobPart.findMany({
      where: { serviceJobId },
      include: PART_INCLUDE,
      orderBy: { id: "asc" },
    });
  }

  /**
   * Quita un repuesto del servicio: revierte el movimiento de inventario
   * (el stock vuelve, vía un InventoryMovement positivo) y borra el
   * registro de consumo — mismo criterio que RepairPartsService.remove(),
   * sin el parámetro `adjustTotal` porque este registro nunca afectó
   * ningún total a cobrar.
   */
  async remove(serviceJobId: number, partId: number, actingUserId: number) {
    const part = await this.prisma.serviceJobPart.findUnique({ where: { id: partId } });
    if (!part || part.serviceJobId !== serviceJobId) {
      throw new NotFoundException("Repuesto no encontrado en este servicio");
    }

    await this.prisma.$transaction(async (tx) => {
      await this.movements.applyMovement(tx, {
        productId: part.productId,
        type: InventoryMovementType.USED_IN_SERVICE_JOB,
        quantity: part.quantity, // devuelve al inventario
        serviceJobId,
        userId: actingUserId,
        notes: "Reversión: repuesto retirado del servicio externo",
      });

      await tx.serviceJobPart.delete({ where: { id: partId } });
    });

    await this.audit.log({
      userId: actingUserId,
      action: "DELETE",
      entityType: "ServiceJobPart",
      entityId: partId,
      previousValue: part,
    });

    return { message: "Repuesto retirado del servicio y stock restituido" };
  }
}
