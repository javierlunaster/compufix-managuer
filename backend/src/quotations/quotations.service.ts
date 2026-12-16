import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Prisma, QuotationStatus, RepairStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RepairPartsService } from "../repair-parts/repair-parts.service";
import { RepairServicesService } from "../repair-services/repair-services.service";
import { normalizeName } from "../common/utils/normalize-name.util";
import { MailService } from "../mail/mail.service";
import { formatCurrency } from "../common/utils/format.util";
import { effectiveQuotationStatus } from "../common/utils/quotation-status.util";
import { CreateQuotationDto } from "./dto/create-quotation.dto";
import { UpdateQuotationDto } from "./dto/update-quotation.dto";
import { UpdateQuotationStatusDto } from "./dto/update-quotation-status.dto";
import { CreateQuotationItemDto } from "./dto/create-quotation-item.dto";

const QUOTATION_DETAIL_INCLUDE = {
  customer: { select: { id: true, fullName: true, phone: true, email: true } },
  sourceOrder: { select: { id: true, orderCode: true, status: true } },
  group: { select: { id: true, groupNumber: true } },
  items: {
    include: {
      product: { select: { id: true, sku: true, description: true } },
      service: { select: { id: true, code: true, name: true, description: true, warrantyMonths: true } },
    },
  },
} satisfies Prisma.CustomerQuotationInclude;

function computeTotals(
  items: { unitPrice: number; quantity: number }[],
  discount = 0,
  tax = 0,
  shipping = 0,
) {
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const total = subtotal - discount + tax + shipping;
  return { subtotal, total };
}

@Injectable()
export class QuotationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(QuotationsService.name);

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private repairParts: RepairPartsService,
    private repairServices: RepairServicesService,
    private mail: MailService,
  ) {}

  /**
   * Una cotización "Enviada"/"Pendiente" nunca vencía sola: solo se
   * revisaba su fecha al hacer un reclamo o al leerla (ver
   * effectiveQuotationStatus, que cubre el intervalo entre que vence y
   * esta corrida). Mismo patrón que WarrantiesService.expireOverdueWarranties
   * — corre a diario y también al arrancar el servidor.
   */
  @Cron("10 0 * * *", { timeZone: "America/Bogota" })
  async expireOverdueQuotations() {
    const result = await this.prisma.customerQuotation.updateMany({
      where: {
        status: { in: [QuotationStatus.SENT, QuotationStatus.PENDING] },
        validUntil: { lt: new Date() },
      },
      data: { status: QuotationStatus.EXPIRED },
    });
    if (result.count > 0) {
      this.logger.log(`Cotizaciones marcadas como vencidas: ${result.count}`);
    }
    return result.count;
  }

  async onApplicationBootstrap() {
    try {
      await this.expireOverdueQuotations();
    } catch (err) {
      this.logger.error("No se pudieron marcar las cotizaciones vencidas al arrancar", err as Error);
    }
  }

  async create(dto: CreateQuotationDto, actingUserId: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) {
      throw new NotFoundException("El cliente indicado no existe");
    }

    if (dto.sourceOrderId) {
      const order = await this.prisma.repairOrder.findUnique({
        where: { id: dto.sourceOrderId },
      });
      if (!order) {
        throw new NotFoundException("La orden de reparación indicada no existe");
      }
      if (order.customerId !== dto.customerId) {
        throw new BadRequestException(
          "La orden de reparación indicada no pertenece a este cliente",
        );
      }
    }

    const itemsForTotals = dto.items.map((i) => ({
      unitPrice: i.unitPrice,
      quantity: i.quantity ?? 1,
    }));
    const { subtotal, total } = computeTotals(
      itemsForTotals,
      dto.discount,
      dto.tax,
      dto.shipping,
    );

    const quotation = await this.prisma.$transaction(async (tx) => {
      // Igual patrón que orderCode: se crea con un número temporal y se
      // corrige al 'COT' + id dentro de la misma transacción.
      const created = await tx.customerQuotation.create({
        data: {
          quotationNumber: `TEMP-${Date.now()}`,
          customerId: dto.customerId,
          sourceOrderId: dto.sourceOrderId,
          subtotal,
          discount: dto.discount ?? 0,
          tax: dto.tax ?? 0,
          shipping: dto.shipping ?? 0,
          total,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
          notes: dto.notes,
          items: {
            create: dto.items.map((i) => ({
              type: i.type,
              productId: i.productId,
              serviceId: i.serviceId,
              description: i.description,
              quantity: i.quantity ?? 1,
              unitPrice: i.unitPrice,
              subtotal: i.unitPrice * (i.quantity ?? 1),
            })),
          },
        },
      });

      return tx.customerQuotation.update({
        where: { id: created.id },
        data: { quotationNumber: `COT${created.id}` },
      });
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "CustomerQuotation",
      entityId: quotation.id,
      newValue: { quotationNumber: quotation.quotationNumber, total },
    });

    return this.findOne(quotation.id);
  }

  async findAll(params: {
    search?: string;
    status?: QuotationStatus;
    customerId?: number;
    page?: number;
    pageSize?: number;
  }) {
    const where: Prisma.CustomerQuotationWhereInput = {};
    const now = new Date();

    // Se filtra también por fecha, no solo por el estado guardado — igual
    // criterio que WarrantiesService.findAll: así la lista queda bien
    // aunque el proceso diario todavía no haya corrido.
    if (params.status === QuotationStatus.EXPIRED) {
      where.OR = [
        { status: QuotationStatus.EXPIRED },
        { status: { in: [QuotationStatus.SENT, QuotationStatus.PENDING] }, validUntil: { lt: now } },
      ];
    } else if (params.status === QuotationStatus.SENT || params.status === QuotationStatus.PENDING) {
      where.status = params.status;
      where.OR = [{ validUntil: null }, { validUntil: { gte: now } }];
    } else if (params.status) {
      where.status = params.status;
    }
    if (params.customerId) {
      where.customerId = params.customerId;
    }
    if (params.search) {
      const normalizedTerm = normalizeName(params.search);
      // where.OR ya pudo quedar ocupado por el filtro de vencimiento de
      // arriba — se combina con AND en vez de pisarlo.
      const searchOr: Prisma.CustomerQuotationWhereInput[] = [
        { quotationNumber: { contains: params.search, mode: "insensitive" } },
        { customer: { normalizedName: { contains: normalizedTerm } } },
      ];
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchOr }];
        delete where.OR;
      } else {
        where.OR = searchOr;
      }
    }

    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? params.pageSize : 50;

    const [rows, total] = await Promise.all([
      this.prisma.customerQuotation.findMany({
        where,
        include: {
          customer: { select: { id: true, fullName: true } },
          sourceOrder: { select: { id: true, orderCode: true } },
          group: { select: { id: true, groupNumber: true } },
        },
        orderBy: { date: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.customerQuotation.count({ where }),
    ]);

    const data = rows.map((q) => ({ ...q, status: effectiveQuotationStatus(q, now) }));
    return { data, total, page, pageSize };
  }

  async findOne(id: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({
      where: { id },
      include: QUOTATION_DETAIL_INCLUDE,
    });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    return { ...quotation, status: effectiveQuotationStatus(quotation) };
  }

  // Se puede seguir editando (totales, ítems) mientras el cliente todavía
  // no se ha pronunciado — incluye SENT/PENDING además de DRAFT, porque en
  // la práctica una cotización ya enviada suele necesitar un ajuste (ej.
  // corregir el envío o el impuesto) antes de que el cliente la apruebe.
  // Una vez aprobada, rechazada, vencida o convertida, el número ya quedó
  // comunicado o ya generó efectos reales, así que se bloquea: si hace
  // falta corregirla, primero hay que devolverla a Borrador/Enviada con
  // updateStatus().
  private async ensureEditable(id: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    const editableStatuses: QuotationStatus[] = [
      QuotationStatus.DRAFT,
      QuotationStatus.SENT,
      QuotationStatus.PENDING,
    ];
    if (!editableStatuses.includes(quotation.status)) {
      throw new BadRequestException(
        "Esta cotización ya no se puede editar — cambia su estado de vuelta a Borrador o Enviada si necesitas modificarla",
      );
    }
    return quotation;
  }

  async update(id: number, dto: UpdateQuotationDto, actingUserId: number) {
    await this.ensureEditable(id);

    const items = await this.prisma.quotationItem.findMany({ where: { quotationId: id } });
    const { subtotal, total } = computeTotals(
      items.map((i) => ({ unitPrice: Number(i.unitPrice), quantity: i.quantity })),
      dto.discount,
      dto.tax,
      dto.shipping,
    );

    const quotation = await this.prisma.customerQuotation.update({
      where: { id },
      data: {
        discount: dto.discount,
        tax: dto.tax,
        shipping: dto.shipping,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
        notes: dto.notes,
        subtotal,
        total,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "UPDATE",
      entityType: "CustomerQuotation",
      entityId: id,
      newValue: dto,
    });

    return this.findOne(quotation.id);
  }

  async addItem(quotationId: number, dto: CreateQuotationItemDto, actingUserId: number) {
    await this.ensureEditable(quotationId);

    const quantity = dto.quantity ?? 1;

    await this.prisma.quotationItem.create({
      data: {
        quotationId,
        type: dto.type,
        productId: dto.productId,
        serviceId: dto.serviceId,
        description: dto.description,
        quantity,
        unitPrice: dto.unitPrice,
        subtotal: dto.unitPrice * quantity,
      },
    });

    await this.recalculateTotals(quotationId);

    await this.audit.log({
      userId: actingUserId,
      action: "ADD_ITEM",
      entityType: "CustomerQuotation",
      entityId: quotationId,
      newValue: dto,
    });

    return this.findOne(quotationId);
  }

  async removeItem(quotationId: number, itemId: number, actingUserId: number) {
    await this.ensureEditable(quotationId);

    const item = await this.prisma.quotationItem.findUnique({ where: { id: itemId } });
    if (!item || item.quotationId !== quotationId) {
      throw new NotFoundException("Ítem no encontrado en esta cotización");
    }

    await this.prisma.quotationItem.delete({ where: { id: itemId } });
    await this.recalculateTotals(quotationId);

    await this.audit.log({
      userId: actingUserId,
      action: "REMOVE_ITEM",
      entityType: "CustomerQuotation",
      entityId: quotationId,
      previousValue: item,
    });

    return this.findOne(quotationId);
  }

  private async recalculateTotals(quotationId: number) {
    const quotation = await this.prisma.customerQuotation.findUniqueOrThrow({
      where: { id: quotationId },
    });
    const items = await this.prisma.quotationItem.findMany({ where: { quotationId } });

    const { subtotal, total } = computeTotals(
      items.map((i) => ({ unitPrice: Number(i.unitPrice), quantity: i.quantity })),
      Number(quotation.discount),
      Number(quotation.tax),
      Number(quotation.shipping),
    );

    await this.prisma.customerQuotation.update({
      where: { id: quotationId },
      data: { subtotal, total },
    });
  }

  /**
   * "Retirar" una cotización de la orden — un descarte real (se elimina el
   * registro, no solo se desvincula), pensado para cotizaciones que se
   * armaron por error o que el cliente nunca va a aprobar. Nunca se permite
   * sobre una CONVERTED: sus repuestos y servicios ya quedaron creados de
   * verdad en la orden (RepairPart/RepairService, con su descuento de
   * inventario ya aplicado) y su total ya se sumó a order.totalValue —
   * borrar el registro de la cotización dejaría esos movimientos sin
   * explicación, sin revertir nada de lo que ya ocurrió.
   */
  async remove(id: number, actingUserId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    if (quotation.status === QuotationStatus.CONVERTED) {
      throw new BadRequestException(
        "Esta cotización ya fue convertida en una orden de reparación — sus repuestos y servicios ya quedaron registrados, así que no se puede retirar.",
      );
    }

    // quotation_items tiene ON DELETE RESTRICT hacia customer_quotations
    // (a propósito, para no perder un ítem por accidente en un delete en
    // cascada) — hay que borrar los ítems primero, en la misma transacción.
    await this.prisma.$transaction([
      this.prisma.quotationItem.deleteMany({ where: { quotationId: id } }),
      this.prisma.customerQuotation.delete({ where: { id } }),
    ]);

    await this.audit.log({
      userId: actingUserId,
      action: "DELETE",
      entityType: "CustomerQuotation",
      entityId: id,
      previousValue: { quotationNumber: quotation.quotationNumber, status: quotation.status },
    });

    return { message: "Cotización retirada" };
  }

  async updateStatus(id: number, dto: UpdateQuotationStatusDto, actingUserId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    if (quotation.status === QuotationStatus.CONVERTED) {
      throw new BadRequestException(
        "Esta cotización ya fue convertida en una orden de reparación y no se puede cambiar de estado",
      );
    }

    const updated = await this.prisma.customerQuotation.update({
      where: { id },
      data: { status: dto.newStatus },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "STATUS_CHANGE",
      entityType: "CustomerQuotation",
      entityId: id,
      previousValue: { status: quotation.status },
      newValue: { status: updated.status },
    });

    const full = await this.findOne(id);

    if (dto.newStatus === QuotationStatus.SENT) {
      await this.mail.sendQuotationSent({
        repairOrderId: full.sourceOrderId,
        to: full.customer.email,
        customerName: full.customer.fullName,
        quotationNumber: full.quotationNumber,
        total: formatCurrency(full.total),
      });
    }

    return full;
  }

  /**
   * Asocia una cotización "suelta" (sin sourceOrderId, se creó sin venir del
   * diagnóstico de una orden) a una orden de reparación ya existente —
   * necesario para poder convertirla después (ver convert(), que exige
   * sourceOrderId). Solo tiene sentido una vez que el cliente ya aprobó la
   * cotización: antes de eso no hay nada que convertir, y permitirlo
   * generaría la tentación de "reservar" una orden para una cotización que
   * todavía puede cambiar o rechazarse.
   */
  async assignToOrder(id: number, orderId: number, actingUserId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    if (quotation.sourceOrderId) {
      throw new BadRequestException("Esta cotización ya está asociada a una orden de reparación");
    }
    if (quotation.status !== QuotationStatus.APPROVED) {
      throw new BadRequestException(
        "Solo se puede asignar a una orden de reparación una cotización ya aprobada por el cliente",
      );
    }

    const order = await this.prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException("La orden de reparación indicada no existe");
    }
    if (order.customerId !== quotation.customerId) {
      throw new BadRequestException(
        "La orden de reparación indicada no pertenece al mismo cliente de la cotización",
      );
    }

    await this.prisma.customerQuotation.update({
      where: { id },
      data: { sourceOrderId: orderId },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "ASSIGN_ORDER",
      entityType: "CustomerQuotation",
      entityId: id,
      newValue: { sourceOrderId: orderId },
    });

    return this.findOne(id);
  }

  /**
   * Convierte una cotización APROBADA en la reparación real (sección 10 del
   * brief: "una cotización aprobada puede convertirse directamente en una
   * orden de reparación"). Requiere que la cotización tenga `sourceOrderId`
   * — solo tiene sentido convertir una cotización que nació del diagnóstico
   * de una orden que ya existe y ya tiene un equipo asociado; una
   * cotización "suelta" (sin orden de origen) no se puede convertir
   * automáticamente porque no hay a qué equipo asociarla.
   *
   * Todo ocurre en UNA transacción: consumir cada repuesto de inventario
   * (vía RepairPartsService.createWithTx, reutilizando exactamente la misma
   * lógica de la Fase 6 — nunca se duplica el descuento de stock), crear
   * los servicios cotizados como RepairService, actualizar el total y el
   * estado de la orden, y marcar la cotización como CONVERTED. Si algo
   * falla a mitad de camino (ej. no hay suficiente stock de un repuesto),
   * TODO se revierte — no queda una conversión a medias.
   */
  async convert(id: number, actingUserId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!quotation) {
      throw new NotFoundException("Cotización no encontrada");
    }
    if (quotation.status !== QuotationStatus.APPROVED) {
      throw new BadRequestException(
        "Solo se puede convertir una cotización en estado Aprobada",
      );
    }
    if (!quotation.sourceOrderId) {
      throw new BadRequestException(
        "Esta cotización no está asociada a una orden de reparación (sourceOrderId), así que no se puede convertir automáticamente. Créala de nuevo indicando sourceOrderId, o crea la orden manualmente.",
      );
    }

    const orderId = quotation.sourceOrderId;

    await this.prisma.$transaction(async (tx) => {
      const order = await tx.repairOrder.findUniqueOrThrow({ where: { id: orderId } });

      for (const item of quotation.items) {
        if (item.type === "PART" && item.productId) {
          const product = await tx.product.findUniqueOrThrow({
            where: { id: item.productId },
          });
          await this.repairParts.createWithTx(
            tx,
            orderId,
            product,
            item.quantity,
            Number(item.unitPrice),
            actingUserId,
          );
        } else if (item.type === "SERVICE" || item.type === "LABOR" || item.type === "OTHER") {
          // Antes solo SERVICE (con serviceId) dejaba registro propio —
          // LABOR y OTHER (mano de obra / cargos ad-hoc, sin servicio de
          // catálogo) se perdían dentro de quotation.total sin ningún
          // rastro por orden. Ahora los tres generan un RepairService
          // (serviceId null para LABOR/OTHER, con la descripción de la
          // cotización) para que aparezcan en "Trabajo realizado" del
          // comprobante de entrega y se puedan costear.
          await this.repairServices.createWithTx(tx, orderId, {
            serviceId: item.serviceId ?? undefined,
            description: item.description,
            price: Number(item.unitPrice) * item.quantity,
          });
        }
      }

      // Se SUMA al total existente, nunca se reemplaza: una orden puede
      // acumular varias cotizaciones convertidas a lo largo del tiempo (ej.
      // un hallazgo adicional durante la reparación) o ya tener un
      // totalValue puesto a mano al recibir el equipo — sobrescribirlo
      // borraba silenciosamente ese valor previo.
      await tx.repairOrder.update({
        where: { id: orderId },
        data: { totalValue: { increment: quotation.total }, status: RepairStatus.APPROVED },
      });

      await tx.repairStatusHistory.create({
        data: {
          repairOrderId: orderId,
          previousStatus: order.status,
          newStatus: RepairStatus.APPROVED,
          userId: actingUserId,
          notes: `Cotización ${quotation.quotationNumber} aprobada y convertida`,
        },
      });

      await tx.customerQuotation.update({
        where: { id },
        data: { status: QuotationStatus.CONVERTED },
      });
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CONVERT",
      entityType: "CustomerQuotation",
      entityId: id,
      newValue: { convertedToOrderId: orderId },
    });

    return this.findOne(id);
  }
}
