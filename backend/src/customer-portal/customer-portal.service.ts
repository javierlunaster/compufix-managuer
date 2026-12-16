import { Injectable, BadRequestException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { CustomerQuotation, QuotationStatus, RepairStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { RepairOrdersService } from "../repair-orders/repair-orders.service";
import { MailService } from "../mail/mail.service";
import { formatCurrency } from "../common/utils/format.util";
import { effectiveQuotationStatus } from "../common/utils/quotation-status.util";
import { CustomerPortalLoginDto } from "./dto/customer-portal-login.dto";

@Injectable()
export class CustomerPortalService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private repairOrders: RepairOrdersService,
    private mail: MailService,
  ) {}

  /**
   * "Usuario" = documento, "contraseña" = el mismo documento (requisito
   * explícito del taller). Es una autenticación deliberadamente débil —
   * el documento de una persona no es un secreto real — pero el alcance
   * de lo que protege es acorde: solo lectura de las propias reparaciones,
   * nunca datos que puedan usarse para hacerle daño a alguien si se filtra
   * (no hay contraseñas de equipos, no hay datos de pago con tarjeta, no
   * hay nada que no sea "en qué va mi reparación").
   */
  async login(dto: CustomerPortalLoginDto) {
    const documentId = dto.documentId.trim();
    const password = dto.password.trim();

    const customer = await this.prisma.customer.findFirst({
      where: { documentId, status: "ACTIVE" },
    });

    // Mensaje genérico a propósito: no decir "documento no encontrado" vs
    // "contraseña incorrecta" evita que alguien use el portal para
    // averiguar qué documentos SÍ están registrados como clientes.
    if (!customer || !customer.documentId || password !== customer.documentId.trim()) {
      throw new UnauthorizedException("Documento o contraseña incorrectos");
    }

    const accessToken = this.jwt.sign({ sub: customer.id, type: "customer" });

    return {
      accessToken,
      customer: { id: customer.id, fullName: customer.fullName },
    };
  }

  findMyOrders(customerId: number) {
    return this.prisma.repairOrder.findMany({
      where: { customerId },
      select: {
        id: true,
        orderCode: true,
        status: true,
        entryDate: true,
        deliveryDate: true,
        totalValue: true,
        paidAmount: true,
        device: {
          select: {
            model: true,
            brand: { select: { name: true } },
            deviceType: { select: { name: true } },
          },
        },
        // Solo el conteo de lo que de verdad necesita su atención — para
        // que "tienes una cotización esperando respuesta" se note desde la
        // lista, sin tener que entrar a cada orden ni cruzarla a mano con
        // "Mis cotizaciones".
        quotations: {
          where: { status: { in: [QuotationStatus.SENT, QuotationStatus.PENDING] } },
          select: { id: true },
        },
      },
      orderBy: { entryDate: "desc" },
    });
  }

  async findMyOrderDetail(customerId: number, orderId: number) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        customerId: true,
        orderCode: true,
        status: true,
        entryDate: true,
        deliveryDate: true,
        reportedIssue: true,
        physicalCondition: true,
        chargerReceived: true,
        batteryReceived: true,
        keyboardReceived: true,
        mouseReceived: true,
        totalValue: true,
        paidAmount: true,
        customerSignatureUrl: true,
        customerSignatureDate: true,
        device: {
          select: {
            model: true,
            serialNumber: true,
            brand: { select: { name: true } },
            deviceType: { select: { name: true } },
          },
        },
        // Fotos generales de la orden — ni de una entrada de bitácora ni de
        // un diagnóstico puntual, esas se muestran junto a su propia
        // entrada de diagnóstico/bitácora más abajo, no aquí.
        photos: {
          where: { repairLogId: null, diagnosticId: null },
          select: { id: true, fileUrl: true, uploadedAt: true, category: true },
          orderBy: { uploadedAt: "desc" },
        },
        // El diagnóstico y la bitácora SÍ se muestran al cliente (a
        // diferencia de las notas internas del técnico en RepairOrder.notes,
        // que siguen sin exponerse): explican qué se encontró y qué se hizo,
        // la misma información que ya recibe impresa en el informe técnico
        // (ver documents.service.ts). Se deja fuera boardReference/chargerIc
        // (referencias de repuesto, sin valor informativo para el cliente) y
        // las banderas booleanas de checklist interno (biosReprogrammed,
        // ecReviewed, ecReprogrammed).
        diagnostics: {
          select: {
            id: true,
            createdAt: true,
            initialSymptom: true,
            componentSuspected: true,
            componentReplaced: true,
            result: true,
            technician: { select: { fullName: true } },
            measurements: {
              select: {
                id: true,
                pointName: true,
                expectedValue: true,
                measuredValue: true,
                unit: true,
                status: true,
              },
            },
            photos: {
              select: { id: true, fileUrl: true, uploadedAt: true },
              orderBy: { uploadedAt: "asc" },
            },
          },
          // Más antiguo primero — igual que logs más abajo: se lee como
          // una secuencia de lo que fue pasando, no con lo último arriba.
          orderBy: { createdAt: "asc" },
        },
        logs: {
          select: {
            id: true,
            date: true,
            procedure: true,
            measurement: true,
            component: true,
            reference: true,
            result: true,
            notes: true,
            technician: { select: { fullName: true } },
            photos: {
              select: { id: true, fileUrl: true, uploadedAt: true },
              orderBy: { uploadedAt: "asc" },
            },
          },
          orderBy: { date: "asc" },
        },
        payments: {
          select: { id: true, date: true, amount: true, method: true },
          orderBy: { date: "desc" },
        },
        warranties: {
          select: { id: true, coverageDescription: true, warrantyEndDate: true, status: true },
          orderBy: { deliveryDate: "desc" },
        },
        // Cotizaciones nacidas de ESTA orden — antes solo se veían en "Mis
        // cotizaciones", una sección aparte que el cliente tenía que saber
        // que existía. Mostrarlas aquí también deja que las ubique justo
        // donde las busca primero: dentro de la reparación a la que
        // pertenecen. El detalle completo (ítems, aprobar/rechazar) sigue
        // viviendo en /portal/quotations/:id — aquí solo el resumen.
        quotations: {
          select: {
            id: true,
            quotationNumber: true,
            date: true,
            status: true,
            total: true,
            validUntil: true,
          },
          orderBy: { date: "desc" },
        },
        // Pruebas de hardware antes de la entrega (teclado, cámara, sonido,
        // disco, periféricos — ver hardware-tests module) — mismo respaldo
        // que ya se imprime en el comprobante de entrega, ahora también
        // visible en el portal.
        hardwareTestResults: {
          select: { id: true, category: true, testName: true, status: true, notes: true, testedAt: true },
          orderBy: { testedAt: "asc" },
        },
        // NUNCA se seleccionan: devicePasswordEncrypted, notes (notas
        // internas del técnico sobre la orden), ni ningún dato de
        // costo/margen.
      },
    });

    // 404 tanto si la orden no existe como si existe pero es de OTRO
    // cliente — un mensaje distinto ("esta orden no es tuya") le
    // confirmaría a alguien que probó un ID ajeno que sí existe una orden
    // con ese número, aunque no sea suya.
    if (!order || order.customerId !== customerId) {
      throw new NotFoundException("Orden no encontrada");
    }

    const { customerId: _omit, ...safeOrder } = order;
    return safeOrder;
  }

  // --- Cotizaciones propias -------------------------------------------
  // Una CustomerQuotation pertenece directamente a un Customer (no
  // siempre a una orden — puede existir antes de que exista una orden,
  // ver Fase 7), así que se listan aparte de "mis reparaciones", no
  // anidadas dentro de una orden específica.

  // Solo se puede aprobar/rechazar mientras sigue esperando respuesta.
  // Una vez aprobada, rechazada, convertida o vencida, es historia — el
  // cliente ya no puede "deshacer" esa decisión desde el portal.
  private readonly APPROVABLE_STATUSES: QuotationStatus[] = [
    QuotationStatus.SENT,
    QuotationStatus.PENDING,
  ];

  // groupId: null — una cotización agrupada (ver QuotationGroup) se
  // muestra al cliente a través del grupo, no suelta además: mostrar las
  // 9 por separado Y la unificada sería confuso ("¿tengo que aprobar 10
  // cosas?").
  async findMyQuotations(customerId: number) {
    const quotations = await this.prisma.customerQuotation.findMany({
      where: { customerId, groupId: null },
      select: {
        id: true,
        quotationNumber: true,
        date: true,
        status: true,
        total: true,
        validUntil: true,
        sourceOrder: { select: { id: true, orderCode: true } },
      },
      orderBy: { date: "desc" },
    });
    return quotations.map((q) => ({ ...q, status: effectiveQuotationStatus(q) }));
  }

  async findMyQuotationDetail(customerId: number, quotationId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({
      where: { id: quotationId },
      select: {
        id: true,
        customerId: true,
        quotationNumber: true,
        date: true,
        status: true,
        subtotal: true,
        discount: true,
        tax: true,
        shipping: true,
        total: true,
        validUntil: true,
        sourceOrder: { select: { id: true, orderCode: true } },
        items: {
          select: {
            id: true,
            description: true,
            quantity: true,
            unitPrice: true,
            subtotal: true,
            service: { select: { description: true, warrantyMonths: true } },
          },
        },
        // "notes" queda fuera a propósito: es un campo de uso libre para
        // el personal, sin una distinción de "nota interna" vs "nota
        // para el cliente" en el modelo — más seguro no mostrarlo que
        // exponer por accidente algo que no era para el cliente.
      },
    });

    if (!quotation || quotation.customerId !== customerId) {
      throw new NotFoundException("Cotización no encontrada");
    }

    const { customerId: _omit, ...safeQuotation } = quotation;
    return { ...safeQuotation, status: effectiveQuotationStatus(safeQuotation) };
  }

  private async ensureOwnedAndApprovable(customerId: number, quotationId: number) {
    const quotation = await this.prisma.customerQuotation.findUnique({ where: { id: quotationId } });
    if (!quotation || quotation.customerId !== customerId) {
      throw new NotFoundException("Cotización no encontrada");
    }
    // effectiveQuotationStatus, no quotation.status directo: sin esto, una
    // cotización que ya venció por fecha pero que el proceso diario
    // todavía no marcó como EXPIRED en la base de datos se podía seguir
    // aprobando desde el portal durante ese intervalo.
    if (!this.APPROVABLE_STATUSES.includes(effectiveQuotationStatus(quotation))) {
      throw new BadRequestException("Esta cotización ya no está pendiente de tu respuesta");
    }
    return quotation;
  }

  /**
   * Aprobar desde el portal solo cambia el estado — a propósito NO
   * convierte la cotización en una orden de reparación automáticamente.
   * Esa conversión sigue siendo un paso manual del personal ("Convertir
   * en reparación", Fase 7), para que alguien del taller revise antes de
   * que se dispare un movimiento de inventario real sin supervisión.
   */
  async approveMyQuotation(customerId: number, quotationId: number) {
    const quotation = await this.ensureOwnedAndApprovable(customerId, quotationId);
    const updated = await this.prisma.customerQuotation.update({
      where: { id: quotationId },
      data: { status: QuotationStatus.APPROVED, respondedAt: new Date() },
    });
    await this.notifyShopOfResponse(quotation, true);
    return updated;
  }

  async rejectMyQuotation(customerId: number, quotationId: number) {
    const quotation = await this.ensureOwnedAndApprovable(customerId, quotationId);
    const updated = await this.prisma.customerQuotation.update({
      where: { id: quotationId },
      data: { status: QuotationStatus.REJECTED, respondedAt: new Date() },
    });
    await this.notifyShopOfResponse(quotation, false);
    return updated;
  }

  // Mejor esfuerzo, igual que el resto de los correos de este sistema: si
  // falla, no se relanza — la aprobación/rechazo del cliente ya quedó
  // guardada de todas formas y eso es lo que de verdad importa.
  private async notifyShopOfResponse(quotation: CustomerQuotation, approved: boolean) {
    try {
      const customer = await this.prisma.customer.findUnique({ where: { id: quotation.customerId } });
      await this.mail.sendQuotationResponseNotice({
        adminPath: `/quotations/${quotation.id}`,
        quotationNumber: quotation.quotationNumber,
        customerName: customer?.fullName ?? "Un cliente",
        total: formatCurrency(quotation.total),
        approved,
      });
    } catch {
      // Ya registrado dentro de MailService — no hay nada más que hacer aquí.
    }
  }

  private async notifyShopOfGroupResponse(
    group: { id: number; groupNumber: string; customerId: number; quotations: { total: unknown }[] },
    approved: boolean,
  ) {
    try {
      const customer = await this.prisma.customer.findUnique({ where: { id: group.customerId } });
      const total = group.quotations.reduce((sum, q) => sum + Number(q.total), 0);
      await this.mail.sendQuotationResponseNotice({
        adminPath: `/quotation-groups/${group.id}`,
        quotationNumber: group.groupNumber,
        customerName: customer?.fullName ?? "Un cliente",
        total: formatCurrency(total),
        approved,
      });
    } catch {
      // Ya registrado dentro de MailService — no hay nada más que hacer aquí.
    }
  }

  // --- Cotizaciones unificadas (QuotationGroup) -------------------------
  // Varios equipos del mismo cliente, un solo total combinado — ver
  // QuotationGroupsService (lado del personal). Acá el cliente solo ve y
  // aprueba/rechaza, nunca crea ni edita el grupo.

  private withGroupTotal<
    T extends { quotations: { status: QuotationStatus; validUntil: Date | null; total: unknown }[] },
  >(group: T) {
    const total = group.quotations.reduce((sum, q) => sum + Number(q.total), 0);
    // effectiveQuotationStatus antes de agregar — mismo motivo que
    // QuotationGroupsService.withComputed (lado del personal).
    const quotations = group.quotations.map((q) => ({ ...q, status: effectiveQuotationStatus(q) }));
    const statuses = quotations.map((q) => q.status);
    let status: QuotationStatus = QuotationStatus.PENDING;
    if (statuses.every((s) => s === QuotationStatus.APPROVED || s === QuotationStatus.CONVERTED)) {
      status = QuotationStatus.APPROVED;
    } else if (statuses.every((s) => s === QuotationStatus.REJECTED)) {
      status = QuotationStatus.REJECTED;
    } else if (statuses.every((s) => s === QuotationStatus.EXPIRED || s === QuotationStatus.REJECTED)) {
      status = QuotationStatus.EXPIRED;
    }
    return { ...group, quotations, total, status };
  }

  async findMyQuotationGroups(customerId: number) {
    const groups = await this.prisma.quotationGroup.findMany({
      where: { customerId },
      select: {
        id: true,
        groupNumber: true,
        date: true,
        quotations: {
          select: { id: true, status: true, validUntil: true, total: true },
        },
      },
      orderBy: { date: "desc" },
    });
    return groups.map((g) => this.withGroupTotal(g));
  }

  async findMyQuotationGroupDetail(customerId: number, groupId: number) {
    const group = await this.prisma.quotationGroup.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        customerId: true,
        groupNumber: true,
        date: true,
        notes: true,
        quotations: {
          select: {
            id: true,
            quotationNumber: true,
            status: true,
            validUntil: true,
            total: true,
            sourceOrder: { select: { id: true, orderCode: true } },
            items: {
              select: {
                id: true,
                description: true,
                quantity: true,
                unitPrice: true,
                subtotal: true,
                service: { select: { description: true, warrantyMonths: true } },
              },
            },
          },
        },
      },
    });
    if (!group || group.customerId !== customerId) {
      throw new NotFoundException("Cotización no encontrada");
    }
    const { customerId: _omit, ...safeGroup } = group;
    return this.withGroupTotal(safeGroup);
  }

  // Mismo criterio que ensureOwnedAndApprovable: el cliente solo puede
  // responder mientras TODAS las cotizaciones del grupo siguen esperando
  // su respuesta — si alguna ya se resolvió por separado (desde el panel
  // del personal, por ejemplo), el grupo ya no se puede aprobar/rechazar
  // como bloque desde aquí.
  private async ensureGroupOwnedAndApprovable(customerId: number, groupId: number) {
    const group = await this.prisma.quotationGroup.findUnique({
      where: { id: groupId },
      include: { quotations: true },
    });
    if (!group || group.customerId !== customerId) {
      throw new NotFoundException("Cotización no encontrada");
    }
    if (
      group.quotations.length === 0 ||
      !group.quotations.every((q) => this.APPROVABLE_STATUSES.includes(effectiveQuotationStatus(q)))
    ) {
      throw new BadRequestException("Esta cotización ya no está pendiente de tu respuesta");
    }
    return group;
  }

  async approveMyQuotationGroup(customerId: number, groupId: number) {
    const group = await this.ensureGroupOwnedAndApprovable(customerId, groupId);
    await this.prisma.customerQuotation.updateMany({
      where: { id: { in: group.quotations.map((q) => q.id) } },
      data: { status: QuotationStatus.APPROVED, respondedAt: new Date() },
    });
    await this.notifyShopOfGroupResponse(group, true);
    return this.findMyQuotationGroupDetail(customerId, groupId);
  }

  async rejectMyQuotationGroup(customerId: number, groupId: number) {
    const group = await this.ensureGroupOwnedAndApprovable(customerId, groupId);
    await this.prisma.customerQuotation.updateMany({
      where: { id: { in: group.quotations.map((q) => q.id) } },
      data: { status: QuotationStatus.REJECTED, respondedAt: new Date() },
    });
    await this.notifyShopOfGroupResponse(group, false);
    return this.findMyQuotationGroupDetail(customerId, groupId);
  }

  // Firmar "recibido a satisfacción" solo tiene sentido cuando el equipo
  // ya está listo para entregar (o ya se marcó como entregado) — antes de
  // eso le quitaría valor a la firma como evidencia real de la entrega.
  private readonly SIGNABLE_STATUSES: RepairStatus[] = [
    RepairStatus.READY_FOR_PICKUP,
    RepairStatus.DELIVERED,
  ];

  /**
   * Firma de entrega desde el propio portal — el cliente confirma que
   * recibió el equipo a satisfacción sin que el taller tenga que
   * imprimir nada. Además de que la orden sea suya y esté en un estado
   * firmable (ver SIGNABLE_STATUSES): solo una vez — si ya existe una
   * firma, no se sobrescribe desde aquí (a diferencia del personal, que
   * sí puede volver a pedirla desde el panel si algo salió mal) — evita
   * que una firma ya registrada, con valor de evidencia, se reemplace
   * sin que nadie del taller se entere.
   */
  async signMyOrder(customerId: number, orderId: number, file: Express.Multer.File) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id: orderId } });
    if (!order || order.customerId !== customerId) {
      throw new NotFoundException("Orden no encontrada");
    }
    if (!this.SIGNABLE_STATUSES.includes(order.status)) {
      throw new BadRequestException(
        "Todavía no puedes firmar esta entrega — se habilita cuando el equipo esté listo para recoger",
      );
    }
    if (order.customerSignatureUrl) {
      throw new BadRequestException(
        "Esta orden ya tiene una firma registrada. Si necesitas corregirla, comunícate con el taller.",
      );
    }

    await this.repairOrders.setSignatureByCustomer(orderId, file);
    return { message: "Firma registrada" };
  }
}
