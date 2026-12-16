import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { CashMovementType, PaymentMethod } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { OpenCashRegisterDto } from "./dto/open-cash-register.dto";
import { CloseCashRegisterDto } from "./dto/close-cash-register.dto";
import { CreateCashMovementDto } from "./dto/create-cash-movement.dto";
import { summarizeMovements } from "./cash-summary.util";

// Mismo criterio que en InventoryMovementsService/RepairPartsService: un
// tipo mínimo que acepta tanto `this.prisma` como el `tx` de una
// transacción externa, para que PaymentsService pueda registrar el ingreso
// de un abono en la misma transacción que actualiza la orden.
type PrismaTxClient = Pick<PrismaService, "cashRegister" | "cashMovement">;

@Injectable()
export class CashService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  /**
   * Solo puede haber UNA caja abierta a la vez en todo el sistema — el
   * brief describe apertura/cierre/arqueo como un proceso diario único del
   * taller, no una caja por usuario o por turno simultáneo.
   */
  async open(dto: OpenCashRegisterDto, actingUserId: number) {
    const existingOpen = await this.prisma.cashRegister.findFirst({
      where: { status: "OPEN" },
    });
    if (existingOpen) {
      throw new BadRequestException(
        `Ya hay una caja abierta (#${existingOpen.id}, abierta ${existingOpen.openedAt.toISOString()}). Ciérrala antes de abrir una nueva.`,
      );
    }

    const register = await this.prisma.cashRegister.create({
      data: {
        openingAmount: dto.openingAmount,
        openedById: actingUserId,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "OPEN",
      entityType: "CashRegister",
      entityId: register.id,
      newValue: { openingAmount: dto.openingAmount },
    });

    return register;
  }

  /**
   * Cierra la caja abierta y calcula el arqueo: monto esperado = apertura +
   * ingresos - egresos registrados durante el turno; diferencia = lo que
   * contaron físicamente menos lo esperado (positivo = sobra, negativo =
   * falta) — tal como pide la sección 19 del brief.
   */
  async close(id: number, dto: CloseCashRegisterDto, actingUserId: number) {
    const register = await this.prisma.cashRegister.findUnique({
      where: { id },
      include: { movements: true },
    });
    if (!register) {
      throw new NotFoundException("Caja no encontrada");
    }
    if (register.status === "CLOSED") {
      throw new BadRequestException("Esta caja ya está cerrada");
    }

    // Solo el efectivo pasa por el cajón: antes se sumaban también los
    // pagos por Nequi, Bancolombia, transferencia y tarjeta, y el
    // esperado nunca podía cuadrar con lo contado.
    const { expectedCash: expectedAmount } = summarizeMovements(
      Number(register.openingAmount),
      register.movements,
    );
    const difference = dto.closingAmount - expectedAmount;

    const closed = await this.prisma.cashRegister.update({
      where: { id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        closedById: actingUserId,
        closingAmount: dto.closingAmount,
        expectedAmount,
        difference,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CLOSE",
      entityType: "CashRegister",
      entityId: id,
      newValue: { closingAmount: dto.closingAmount, expectedAmount, difference },
    });

    return closed;
  }

  async findCurrent() {
    const register = await this.prisma.cashRegister.findFirst({
      where: { status: "OPEN" },
      include: {
        movements: {
          orderBy: { date: "desc" },
          include: {
            user: { select: { id: true, fullName: true } },
            repairOrder: { select: { id: true, orderCode: true } },
          },
        },
        openedBy: { select: { id: true, fullName: true } },
      },
    });
    if (!register) {
      return null;
    }
    return {
      ...register,
      summary: summarizeMovements(Number(register.openingAmount), register.movements),
    };
  }

  /**
   * Para avisar en los formularios de cobro (abonos, ventas, servicios
   * externos) que no hay caja abierta. Abierto a cualquier usuario: solo
   * dice si hay caja, no muestra montos.
   */
  async getStatus() {
    const current = await this.prisma.cashRegister.findFirst({
      where: { status: "OPEN" },
      select: { id: true, openedAt: true },
    });
    return { open: !!current, openedAt: current?.openedAt ?? null };
  }

  findAll() {
    return this.prisma.cashRegister.findMany({
      orderBy: { openedAt: "desc" },
      include: {
        openedBy: { select: { id: true, fullName: true } },
        closedBy: { select: { id: true, fullName: true } },
      },
      take: 60,
    });
  }

  async findOne(id: number) {
    const register = await this.prisma.cashRegister.findUnique({
      where: { id },
      include: {
        movements: {
          orderBy: { date: "desc" },
          include: {
            user: { select: { id: true, fullName: true } },
            repairOrder: { select: { id: true, orderCode: true } },
          },
        },
        openedBy: { select: { id: true, fullName: true } },
        closedBy: { select: { id: true, fullName: true } },
      },
    });
    if (!register) {
      throw new NotFoundException("Caja no encontrada");
    }
    return {
      ...register,
      summary: summarizeMovements(Number(register.openingAmount), register.movements),
    };
  }

  /**
   * Registro manual de un movimiento (ej. un gasto de envío, una compra en
   * efectivo). Requiere que haya una caja abierta.
   */
  async createMovement(dto: CreateCashMovementDto, actingUserId: number) {
    const current = await this.prisma.cashRegister.findFirst({
      where: { status: "OPEN" },
    });
    if (!current) {
      throw new BadRequestException(
        "No hay una caja abierta — ábrela antes de registrar movimientos",
      );
    }

    if (dto.repairOrderId) {
      const order = await this.prisma.repairOrder.findUnique({
        where: { id: dto.repairOrderId },
      });
      if (!order) {
        throw new NotFoundException("La orden de reparación indicada no existe");
      }
    }

    const movement = await this.prisma.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: dto.type,
        category: dto.category,
        amount: dto.amount,
        description: dto.description,
        repairOrderId: dto.repairOrderId,
        paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
        userId: actingUserId,
      },
      include: { repairOrder: { select: { id: true, orderCode: true } } },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "CashMovement",
      entityId: movement.id,
      newValue: dto,
    });

    return movement;
  }

  /**
   * Integración automática con Pagos y Ventas (ver PaymentsService y
   * SalesService): si hay una caja abierta al momento de registrar un
   * abono o una venta, se refleja como ingreso de caja en la misma
   * transacción — sin bloquear la operación si no hay caja abierta (se
   * decidió que el registro no debe depender de la disciplina de caja del
   * día; queda como "mejor esfuerzo"). `paymentId`/`saleId` son
   * mutuamente excluyentes: cada llamador pasa solo el que le corresponde,
   * para que FinanceService pueda distinguir de dónde vino el movimiento
   * y no contarlo dos veces (ya lee payments/sales directo de su propia
   * tabla).
   */
  async recordIncomeIfRegisterOpen(
    tx: PrismaTxClient,
    params: {
      category: string;
      amount: number;
      paymentId?: number;
      saleId?: number;
      // Orden de reparación a la que pertenece el abono, si aplica — sin
      // esto, la columna "Reparación" de Caja quedaba vacía aunque la
      // descripción del movimiento ya dijera "Abono a orden C123".
      repairOrderId?: number;
      userId: number;
      description?: string;
      paymentMethod?: PaymentMethod | null;
    },
  ) {
    const current = await tx.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.INCOME,
        category: params.category,
        amount: params.amount,
        paymentId: params.paymentId,
        saleId: params.saleId,
        repairOrderId: params.repairOrderId,
        description: params.description,
        paymentMethod: params.paymentMethod ?? PaymentMethod.CASH,
        userId: params.userId,
      },
    });
  }

  /**
   * Egreso real por devolver dinero a un cliente (ver PaymentsService.refund)
   * — típicamente porque una orden quedó con saldo a favor del cliente tras
   * quitar un repuesto/servicio cotizado que al final no se usó. A
   * diferencia de reverseSaleIncomeIfStillOpen (que anula un ingreso que
   * nunca debió contarse), este SÍ es un gasto real de caja: el abono
   * original se queda en el historial tal cual, y esto es un evento nuevo
   * e independiente. Por eso usa `repairOrderId` (metadata, cuenta en
   * Finanzas) y no `paymentId` (que FinanceService excluye para no
   * duplicar).
   */
  async recordRefundExpenseIfRegisterOpen(
    tx: PrismaTxClient,
    params: {
      category: string;
      amount: number;
      repairOrderId: number;
      userId: number;
      description?: string;
      paymentMethod?: PaymentMethod | null;
    },
  ) {
    const current = await tx.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.EXPENSE,
        category: params.category,
        amount: params.amount,
        repairOrderId: params.repairOrderId,
        description: params.description,
        paymentMethod: params.paymentMethod ?? PaymentMethod.CASH,
        userId: params.userId,
      },
    });
  }

  /**
   * Ingreso al registrar que el cliente pagó una cuenta de cobro de
   * Servicios externos (ver ServiceJobsService.markClientPaid) — por el
   * chargedAmount COMPLETO, no solo la parte del taller: ese dinero
   * incluye lo que después hay que pagarle al técnico (ver
   * recordTechnicianPaymentExpenseIfRegisterOpen), así que debe entrar
   * todo a caja primero. A diferencia de una Venta, NO se asume cobrado
   * al crear el trabajo — el pago del cliente puede tardar.
   */
  async recordServiceJobIncomeIfRegisterOpen(
    tx: PrismaTxClient,
    params: { category: string; amount: number; serviceJobId: number; userId: number; description?: string; paymentMethod?: PaymentMethod | null },
  ) {
    const current = await tx.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.INCOME,
        category: params.category,
        amount: params.amount,
        serviceJobId: params.serviceJobId,
        description: params.description,
        paymentMethod: params.paymentMethod ?? PaymentMethod.CASH,
        userId: params.userId,
      },
    });
  }

  /**
   * Egreso real al pagarle al técnico su parte de un trabajo externo (ver
   * ServiceJobsService.markTechnicianPaid) — dinero saliendo de caja de
   * verdad, por eso cuenta en Finanzas igual que cualquier otro egreso
   * manual (no es el espejo de nada que ya se haya contado aparte).
   */
  async recordTechnicianPaymentExpenseIfRegisterOpen(
    tx: PrismaTxClient,
    params: { category: string; amount: number; serviceJobId: number; userId: number; description?: string; paymentMethod?: PaymentMethod | null },
  ) {
    const current = await tx.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.EXPENSE,
        category: params.category,
        amount: params.amount,
        serviceJobId: params.serviceJobId,
        description: params.description,
        paymentMethod: params.paymentMethod ?? PaymentMethod.CASH,
        userId: params.userId,
      },
    });
  }

  /**
   * Reversa el/los ingreso(s) de una venta cancelada (ver
   * SalesService.cancel) — un egreso por cada uno, marcado con el mismo
   * `saleId` para que FinanceService lo excluya igual que el ingreso
   * original (no es un gasto real, es una corrección del arqueo de
   * caja). Una venta con saldo pendiente puede tener más de un ingreso
   * de caja: el inicial (tagueado con `saleId` directo, ver
   * SalesService.create) y uno por cada abono posterior que se le haya
   * registrado (tagueado con `paymentId`, ver PaymentsService.create) —
   * por eso `paymentIds` además de `saleId`. Cada uno se reversa en SU
   * PROPIA caja de origen, y solo si esa caja sigue abierta: si ya se
   * cerró, no se toca — el arqueo de un día cerrado es un snapshot
   * congelado, no se corrige retroactivamente, igual que el resto del
   * sistema no permite editar historia ya cerrada.
   */
  async reverseSaleIncomeIfStillOpen(
    tx: PrismaTxClient,
    params: { saleId: number; paymentIds: number[]; userId: number; description?: string },
  ) {
    const originalMovements = await tx.cashMovement.findMany({
      where: {
        type: CashMovementType.INCOME,
        OR: [{ saleId: params.saleId }, { paymentId: { in: params.paymentIds } }],
      },
      include: { cashRegister: true },
    });

    const reversed = [];
    for (const movement of originalMovements) {
      if (movement.cashRegister.status !== "OPEN") {
        continue;
      }
      reversed.push(
        await tx.cashMovement.create({
          data: {
            cashRegisterId: movement.cashRegisterId,
            type: CashMovementType.EXPENSE,
            category: "Venta cancelada",
            amount: movement.amount,
            paymentMethod: movement.paymentMethod,
            saleId: params.saleId,
            description: params.description,
            userId: params.userId,
          },
        }),
      );
    }
    return reversed;
  }

  /**
   * Integración automática con Compras (ver PurchasesService): a
   * diferencia de una venta (que siempre se registra como ya cobrada), una
   * compra puede quedar PENDING (a crédito con el proveedor) — el dinero
   * solo sale de caja de verdad cuando queda PAID, ya sea al crearla
   * directamente pagada o al marcarla como pagada después. Mismo criterio
   * de "mejor esfuerzo" que el resto: si no hay caja abierta, no bloquea
   * la compra, simplemente no queda reflejada en caja.
   */
  async recordExpenseIfRegisterOpen(
    tx: PrismaTxClient,
    params: { category: string; amount: number; purchaseId: number; userId: number; description?: string; paymentMethod?: PaymentMethod | null },
  ) {
    const current = await tx.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.EXPENSE,
        category: params.category,
        amount: params.amount,
        purchaseId: params.purchaseId,
        description: params.description,
        paymentMethod: params.paymentMethod ?? PaymentMethod.CASH,
        userId: params.userId,
      },
    });
  }

  /**
   * Reversa el egreso de una compra que se corrigió de PAID de vuelta a
   * pendiente/parcial (ver PurchasesService.updatePaymentStatus) — un
   * ingreso por el mismo monto, mismo criterio que
   * reverseSaleIncomeIfStillOpen: solo si la caja donde se registró el
   * egreso original sigue abierta.
   */
  async reversePurchaseExpenseIfStillOpen(
    tx: PrismaTxClient,
    params: { purchaseId: number; amount: number; userId: number; description?: string },
  ) {
    const originalMovement = await tx.cashMovement.findFirst({
      where: { purchaseId: params.purchaseId, type: CashMovementType.EXPENSE },
      include: { cashRegister: true },
    });
    if (!originalMovement || originalMovement.cashRegister.status !== "OPEN") {
      return null;
    }

    return tx.cashMovement.create({
      data: {
        cashRegisterId: originalMovement.cashRegisterId,
        type: CashMovementType.INCOME,
        category: "Compra revertida a pendiente",
        amount: params.amount,
        paymentMethod: originalMovement.paymentMethod,
        purchaseId: params.purchaseId,
        description: params.description,
        userId: params.userId,
      },
    });
  }

  /**
   * Cobros que quedaron registrados (en la orden, la venta o la cuenta de
   * cobro) pero que no entraron a ninguna caja porque no había una
   * abierta en ese momento. Antes eso pasaba sin aviso; ahora se listan en
   * la pantalla de Caja para poder pasarlos a la caja abierta.
   */
  async findUnrecordedCollections(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [payments, sales, serviceJobs] = await Promise.all([
      this.prisma.payment.findMany({
        where: { date: { gte: since }, cashMovements: { none: {} } },
        include: {
          customer: { select: { id: true, fullName: true } },
          repairOrder: { select: { id: true, orderCode: true } },
        },
        orderBy: { date: "desc" },
      }),
      this.prisma.sale.findMany({
        where: {
          status: "ACTIVE",
          date: { gte: since },
          paidAmount: { gt: 0 },
          cashMovements: { none: { type: CashMovementType.INCOME } },
        },
        include: {
          customer: { select: { id: true, fullName: true } },
          payments: { select: { amount: true } },
        },
        orderBy: { date: "desc" },
      }),
      this.prisma.serviceJob.findMany({
        where: {
          status: "ACTIVE",
          clientPaymentStatus: "PAID",
          date: { gte: since },
          cashMovements: { none: { type: CashMovementType.INCOME } },
        },
        include: { customer: { select: { id: true, fullName: true } } },
        orderBy: { date: "desc" },
      }),
    ]);

    const items = [
      ...payments.map((p) => ({
        kind: "payment" as const,
        id: p.id,
        date: p.date,
        amount: Number(p.amount),
        paymentMethod: p.method,
        customerName: p.customer.fullName,
        category: p.repairOrderId ? "Reparaciones" : p.saleId ? "Ventas" : "Abonos",
        label: p.repairOrder
          ? `Abono a orden ${p.repairOrder.orderCode}`
          : p.saleId
            ? `Abono a venta #${p.saleId}`
            : "Abono general",
        repairOrder: p.repairOrder,
      })),
      // Lo que se pagó al crear la venta: paidAmount menos los abonos
      // posteriores (esos ya salen arriba como pagos).
      ...sales
        .map((s) => {
          const laterPayments = s.payments.reduce((sum, p) => sum + Number(p.amount), 0);
          return {
            kind: "sale" as const,
            id: s.id,
            date: s.date,
            amount: Number(s.paidAmount) - laterPayments,
            paymentMethod: s.paymentMethod,
            customerName: s.customer?.fullName ?? "Venta de mostrador",
            category: "Ventas",
            label: `Venta #${s.id}`,
            repairOrder: null,
          };
        })
        .filter((s) => s.amount > 0),
      // Las cuentas de cobro no guardan cuándo se pagaron; se usa su fecha.
      ...serviceJobs.map((j) => ({
        kind: "service-job" as const,
        id: j.id,
        date: j.date,
        amount: Number(j.chargedAmount),
        paymentMethod: null as PaymentMethod | null,
        customerName: j.customer.fullName,
        category: "Servicios externos",
        label: `Cuenta de cobro N° ${j.accountNumber}`,
        repairOrder: null,
      })),
    ];

    items.sort((a, b) => b.date.getTime() - a.date.getTime());
    return items;
  }

  /**
   * Pasa a la caja abierta un cobro que quedó por fuera (ver
   * findUnrecordedCollections). Crea el mismo movimiento que se habría
   * creado si la caja hubiera estado abierta, con la fecha de hoy y una
   * nota con la fecha original.
   */
  async recordUnrecordedCollection(
    kind: "payment" | "sale" | "service-job",
    id: number,
    actingUserId: number,
    paymentMethodOverride?: PaymentMethod,
  ) {
    const current = await this.prisma.cashRegister.findFirst({ where: { status: "OPEN" } });
    if (!current) {
      throw new BadRequestException("No hay una caja abierta — ábrela antes de pasar cobros a caja");
    }

    const pending = (await this.findUnrecordedCollections(365)).find(
      (item) => item.kind === kind && item.id === id,
    );
    if (!pending) {
      throw new BadRequestException("Ese cobro ya está en una caja o no existe");
    }

    const originalDate = new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(pending.date);
    const description = `${pending.label} — ${pending.customerName} (cobrado el ${originalDate}, sin caja abierta)`;
    const paymentMethod = paymentMethodOverride ?? pending.paymentMethod ?? PaymentMethod.CASH;

    const movement = await this.prisma.cashMovement.create({
      data: {
        cashRegisterId: current.id,
        type: CashMovementType.INCOME,
        category: pending.category,
        amount: pending.amount,
        paymentMethod,
        paymentId: kind === "payment" ? id : undefined,
        saleId: kind === "sale" ? id : undefined,
        serviceJobId: kind === "service-job" ? id : undefined,
        description,
        userId: actingUserId,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "RECORD_LATE",
      entityType: "CashMovement",
      entityId: movement.id,
      newValue: { kind, id, amount: pending.amount, paymentMethod },
    });

    return movement;
  }
}
