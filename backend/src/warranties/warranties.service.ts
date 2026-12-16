import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma, RepairStatus, WarrantyStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RepairOrdersService } from "../repair-orders/repair-orders.service";
import type { AuthenticatedUser } from "../auth/decorators/current-user.decorator";
import { CreateWarrantyDto } from "./dto/create-warranty.dto";
import { UpdateWarrantyDto } from "./dto/update-warranty.dto";
import { ClaimWarrantyDto } from "./dto/claim-warranty.dto";
import { effectiveWarrantyStatus } from "../common/utils/warranty-status.util";
import { normalizeName } from "../common/utils/normalize-name.util";

@Injectable()
export class WarrantiesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WarrantiesService.name);

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private repairOrders: RepairOrdersService,
  ) {}

  /**
   * Una garantía nace ACTIVE y antes nada la pasaba a EXPIRED: solo
   * claim() revisaba la fecha. Por eso las vencidas seguían saliendo como
   * "Vigente" en la lista, en el filtro y en el PDF. Este proceso corre
   * cada día a las 00:05 hora de Colombia y también al arrancar el
   * servidor (cubre los días en que el servidor estuvo apagado a esa
   * hora). Solo toca ACTIVE: una garantía CLAIMED se queda como está.
   */
  @Cron("5 0 * * *", { timeZone: "America/Bogota" })
  async expireOverdueWarranties() {
    const result = await this.prisma.warranty.updateMany({
      where: { status: WarrantyStatus.ACTIVE, warrantyEndDate: { lt: new Date() } },
      data: { status: WarrantyStatus.EXPIRED },
    });
    if (result.count > 0) {
      this.logger.log(`Garantías marcadas como vencidas: ${result.count}`);
    }
    return result.count;
  }

  async onApplicationBootstrap() {
    try {
      await this.expireOverdueWarranties();
    } catch (err) {
      // No debe impedir que el servidor arranque: el cron diario lo
      // vuelve a intentar.
      this.logger.error("No se pudieron marcar las garantías vencidas al arrancar", err as Error);
    }
  }

  private async ensureOrderExists(orderId: number) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    return order;
  }

  /**
   * Genera la garantía al entregar un equipo (sección 17 del brief). La
   * fecha de inicio es la de entrega; la fecha de fin se calcula sumando
   * los meses de cobertura — así quien entrega el equipo piensa en "3
   * meses en la pantalla", no en una fecha exacta que tendría que calcular
   * a mano.
   */
  async create(orderId: number, dto: CreateWarrantyDto, actingUserId: number) {
    const order = await this.ensureOrderExists(orderId);

    const deliveryDate = dto.deliveryDate ? new Date(dto.deliveryDate) : new Date();
    const warrantyEndDate = new Date(deliveryDate);
    warrantyEndDate.setMonth(warrantyEndDate.getMonth() + dto.warrantyMonths);

    const warranty = await this.prisma.warranty.create({
      data: {
        repairOrderId: orderId,
        deliveryDate,
        warrantyStartDate: deliveryDate,
        warrantyEndDate,
        coverageDescription: dto.coverageDescription,
        status: WarrantyStatus.ACTIVE,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "Warranty",
      entityId: warranty.id,
      newValue: { repairOrderId: orderId, warrantyEndDate },
    });

    return warranty;
  }

  findAllForOrder(orderId: number) {
    return this.prisma.warranty.findMany({
      where: { repairOrderId: orderId },
      orderBy: { deliveryDate: "desc" },
    });
  }

  /**
   * `expiringWithinDays` cubre por adelantado la alerta "garantía próxima
   * a vencer" del Dashboard (sección 4 del brief) — el Dashboard como
   * pantalla agregada llega en una fase posterior, pero la consulta que lo
   * alimentará ya puede existir y probarse desde ya.
   */
  async findAll(
    params: {
      status?: WarrantyStatus;
      expiringWithinDays?: number;
      search?: string;
      page?: number;
      pageSize?: number;
    },
    actingUser?: AuthenticatedUser,
  ) {
    const where: Prisma.WarrantyWhereInput = {};
    const now = new Date();
    // Se filtra también por fecha, no solo por el estado guardado: así la
    // lista queda bien aunque el proceso diario todavía no haya corrido
    // (por ejemplo, una garantía que vence hoy a media mañana).
    if (params.status === WarrantyStatus.ACTIVE) {
      where.status = WarrantyStatus.ACTIVE;
      where.warrantyEndDate = { gte: now };
    } else if (params.status === WarrantyStatus.EXPIRED) {
      where.OR = [
        { status: WarrantyStatus.EXPIRED },
        { status: WarrantyStatus.ACTIVE, warrantyEndDate: { lt: now } },
      ];
    } else if (params.status) {
      where.status = params.status;
    }
    if (params.expiringWithinDays !== undefined) {
      const limit = new Date();
      limit.setDate(limit.getDate() + params.expiringWithinDays);
      where.status = WarrantyStatus.ACTIVE;
      where.warrantyEndDate = { lte: limit, gte: now };
    }
    // Se arma aparte (no directo en where.repairOrder) porque dos criterios
    // distintos pueden necesitar filtrar por repairOrder a la vez: el
    // técnico restringido a lo suyo, y la búsqueda por código de orden o
    // cliente — los dos tienen que combinarse en el mismo objeto, no
    // pisarse el uno al otro.
    const repairOrderWhere: Prisma.RepairOrderWhereInput = {};
    // Sin actingUser (ej. la llamada interna del Dashboard) no se filtra —
    // solo se restringe cuando el propio endpoint de Garantías identifica
    // a un Técnico consultando directamente.
    if (actingUser?.roleName === "Técnico") {
      repairOrderWhere.technicianId = actingUser.id;
    }
    if (params.search) {
      const normalizedTerm = normalizeName(params.search);
      repairOrderWhere.OR = [
        { orderCode: { contains: params.search, mode: "insensitive" } },
        { customer: { normalizedName: { contains: normalizedTerm } } },
      ];
    }
    if (Object.keys(repairOrderWhere).length > 0) {
      where.repairOrder = repairOrderWhere;
    }

    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? params.pageSize : 50;

    const [rows, total] = await Promise.all([
      this.prisma.warranty.findMany({
        where,
        include: {
          repairOrder: {
            select: {
              id: true,
              orderCode: true,
              customer: { select: { id: true, fullName: true, phone: true } },
            },
          },
        },
        orderBy: { warrantyEndDate: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.warranty.count({ where }),
    ]);
    const data = rows.map((w) => ({ ...w, status: effectiveWarrantyStatus(w, now) }));
    return { data, total, page, pageSize };
  }

  async findOne(id: number) {
    const warranty = await this.prisma.warranty.findUnique({
      where: { id },
      include: {
        repairOrder: {
          select: {
            id: true,
            orderCode: true,
            customerId: true,
            deviceId: true,
            customer: { select: { id: true, fullName: true, phone: true } },
          },
        },
        claimingCustomer: { select: { id: true, fullName: true } },
      },
    });
    if (!warranty) {
      throw new NotFoundException("Garantía no encontrada");
    }
    return { ...warranty, status: effectiveWarrantyStatus(warranty) };
  }

  async update(id: number, dto: UpdateWarrantyDto, actingUserId: number) {
    const current = await this.findOne(id);

    // Si se corrige la fecha de fin, el estado se recalcula con ella: una
    // garantía vencida a la que se le amplía la fecha vuelve a estar
    // vigente, y una vigente a la que se le pone una fecha ya pasada queda
    // vencida. Una garantía reclamada no cambia de estado.
    const newEndDate = dto.warrantyEndDate ? new Date(dto.warrantyEndDate) : undefined;
    let newStatus: WarrantyStatus | undefined;
    if (newEndDate && current.status !== WarrantyStatus.CLAIMED) {
      newStatus = newEndDate < new Date() ? WarrantyStatus.EXPIRED : WarrantyStatus.ACTIVE;
    }

    const warranty = await this.prisma.warranty.update({
      where: { id },
      data: {
        coverageDescription: dto.coverageDescription,
        warrantyEndDate: newEndDate,
        status: newStatus,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "UPDATE",
      entityType: "Warranty",
      entityId: id,
      newValue: dto,
    });

    return warranty;
  }

  /**
   * Reclamo de garantía (sección 17 del brief: "si un cliente vuelve por
   * garantía, debe poder relacionarse con la reparación original"). En vez
   * de duplicar la lógica de creación de órdenes, reutiliza
   * RepairOrdersService — la nueva orden nace para el MISMO equipo
   * (Device), que es justamente lo que permite rastrear el historial
   * completo de ese equipo (Regla 6, ya soportada desde la Fase 3): la
   * relación no es un campo nuevo, es el mismo `deviceId` compartido entre
   * ambas órdenes.
   */
  async claim(id: number, dto: ClaimWarrantyDto, actingUserId: number) {
    const warranty = await this.prisma.warranty.findUnique({
      where: { id },
      include: { repairOrder: true },
    });
    if (!warranty) {
      throw new NotFoundException("Garantía no encontrada");
    }
    if (warranty.status === WarrantyStatus.CLAIMED) {
      throw new BadRequestException("Esta garantía ya fue reclamada anteriormente");
    }
    if (warranty.status === WarrantyStatus.EXPIRED || warranty.warrantyEndDate < new Date()) {
      throw new BadRequestException(
        `Esta garantía venció el ${warranty.warrantyEndDate.toISOString().slice(0, 10)}`,
      );
    }

    const originalOrder = warranty.repairOrder;

    // Reutiliza el flujo normal de recepción (genera código C#####,
    // historial de estado inicial, todo dentro de su propia transacción).
    const claimOrder = await this.repairOrders.create(
      {
        customerId: dto.claimingCustomerId ?? originalOrder.customerId,
        deviceId: originalOrder.deviceId,
        reportedIssue: dto.reportedIssue,
        entryReason: `Reclamo de garantía #${warranty.id} (orden original ${originalOrder.orderCode})`,
      },
      actingUserId,
    );

    // Mueve la nueva orden directo a estado "En garantía" — reutiliza
    // updateStatus() en vez de escribir el estado a mano, así queda su
    // propia entrada en RepairStatusHistory igual que cualquier otro
    // cambio de estado.
    await this.repairOrders.updateStatus(
      claimOrder.id,
      { newStatus: RepairStatus.WARRANTY, notes: `Reclamo de garantía #${warranty.id}` },
      actingUserId,
    );

    const updatedWarranty = await this.prisma.warranty.update({
      where: { id },
      data: {
        status: WarrantyStatus.CLAIMED,
        claimingCustomerId: dto.claimingCustomerId ?? originalOrder.customerId,
        claimNotes: dto.claimNotes,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CLAIM",
      entityType: "Warranty",
      entityId: id,
      newValue: { claimOrderId: claimOrder.id },
    });

    return { warranty: updatedWarranty, claimOrder };
  }
}
