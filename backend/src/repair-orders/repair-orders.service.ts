import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, QuotationStatus, RepairStatus, WarrantyStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { encryptSecret, decryptSecret } from "../common/utils/encryption.util";
import { normalizeName } from "../common/utils/normalize-name.util";
import type { AuthenticatedUser } from "../auth/decorators/current-user.decorator";
import { CreateRepairOrderDto } from "./dto/create-repair-order.dto";
import { UpdateRepairOrderDto } from "./dto/update-repair-order.dto";
import { UpdateStatusDto } from "./dto/update-status.dto";
import { AssignTechnicianDto } from "./dto/assign-technician.dto";
import { AddProcedureDto } from "./dto/add-procedure.dto";
import { AdjustOrderTotalDto } from "./dto/adjust-order-total.dto";
import { MailService } from "../mail/mail.service";
import { StorageService } from "../storage/storage.service";
import { formatCurrency } from "../common/utils/format.util";
import { effectiveQuotationStatus } from "../common/utils/quotation-status.util";

// Incluye estándar para el "expediente técnico" (sección 30 del brief).
// Deliberadamente NO selecciona devicePasswordEncrypted: esa contraseña
// solo se expone por el endpoint dedicado y restringido por rol.
const ORDER_DETAIL_INCLUDE = {
  customer: true,
  technician: {
    select: { id: true, fullName: true, specialty: true, signatureUrl: true },
  },
  device: { include: { deviceType: true, brand: true } },
  statusHistory: {
    orderBy: { changedAt: "desc" as const },
    include: { user: { select: { id: true, fullName: true } } },
  },
  procedures: { orderBy: { performedAt: "desc" as const } },
  diagnostics: {
    // Orden cronológico (más antiguo primero) — igual que logs más abajo:
    // el informe técnico y la pestaña Diagnóstico deben leerse como una
    // secuencia de lo que pasó, no con el último hallazgo arriba.
    orderBy: { createdAt: "asc" as const },
    include: {
      measurements: true,
      technician: { select: { id: true, fullName: true } },
      photos: { orderBy: { uploadedAt: "asc" as const } },
    },
  },
  logs: {
    orderBy: { date: "asc" as const },
    include: {
      technician: { select: { id: true, fullName: true } },
      photos: { orderBy: { uploadedAt: "asc" as const } },
    },
  },
  partsUsed: {
    include: {
      product: { select: { id: true, sku: true, description: true, warrantyMonths: true } },
    },
  },
  servicesUsed: {
    include: { service: { select: { id: true, code: true, name: true, warrantyMonths: true } } },
  },
  quotations: {
    select: { id: true, quotationNumber: true, status: true, validUntil: true, total: true },
  },
  payments: {
    include: { user: { select: { id: true, fullName: true } } },
    orderBy: { date: "desc" as const },
  },
  warranties: { orderBy: { deliveryDate: "desc" as const } },
  emailNotifications: { orderBy: { sentAt: "desc" as const } },
  hardwareTestResults: {
    orderBy: { testedAt: "asc" as const },
    include: { testedBy: { select: { id: true, fullName: true } } },
  },
  photos: {
    // Ni de bitácora ni de un diagnóstico puntual — mismo filtro que ya
    // usa AttachmentsService.findGeneralPhotosForOrder(); este campo se
    // había quedado desactualizado cuando se agregaron las fotos de
    // diagnóstico, dejando que se colaran aquí también.
    where: { repairLogId: null, diagnosticId: null },
    orderBy: { uploadedAt: "desc" as const },
    include: { uploadedBy: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.RepairOrderInclude;

function withBalance<
  T extends {
    totalValue: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    quotations: { status: QuotationStatus; validUntil: Date | null }[];
  },
>(order: T) {
  const balance = order.totalValue.minus(order.paidAmount);
  // Mismo motivo que en todos los demás lugares que muestran el estado de
  // una CustomerQuotation: sin esto, el expediente de la orden podía
  // seguir mostrando "Enviada" en una cotización que ya venció por fecha.
  const quotations = order.quotations.map((q) => ({ ...q, status: effectiveQuotationStatus(q) }));
  return { ...order, balance, quotations };
}

/**
 * Encabezados ordenables de la lista de Reparaciones (sección "Días en
 * taller" pedida después de las mejoras de prioridad Baja). No incluye
 * "daysInShop" a propósito: esa columna necesita un comparador aparte
 * (ver sortByDaysInShop), no se puede expresar como un simple orderBy de
 * Prisma — se explica ahí mismo por qué.
 */
function buildOrderBy(
  sortBy: string | undefined,
  sortDir: "asc" | "desc" | undefined,
): Prisma.RepairOrderOrderByWithRelationInput {
  if (!sortBy) {
    return { entryDate: "desc" };
  }
  const dir = sortDir ?? "desc";
  switch (sortBy) {
    case "orderCode":
      // orderCode es siempre "C" + id (ver create() más abajo) — ordenar
      // por el id numérico da el mismo resultado que un orden "numérico"
      // del código, sin el problema de ordenar el texto tal cual (donde
      // "C81" queda después de "C132" porque '8' > '1' como carácter).
      return { id: dir };
    case "customer":
      return { customer: { fullName: dir } };
    case "device":
      return { device: { model: dir } };
    case "technician":
      return { technician: { fullName: dir } };
    case "estimatedDeliveryDate":
      return { estimatedDeliveryDate: dir };
    case "status":
      return { status: dir };
    case "entryDate":
    default:
      return { entryDate: dir };
  }
}

// Mismo criterio que RepairOrdersPage.daysInShop en el frontend: un
// equipo ya entregado o cancelado deja de "estar en el taller".
const NOT_IN_SHOP: RepairStatus[] = [RepairStatus.DELIVERED, RepairStatus.CANCELLED];

/**
 * "Días en taller" no es una columna propia — se calcula a partir de
 * entryDate (más antiguo = más días) — así que ordenar por ahí no es un
 * simple orderBy de Prisma por dos razones: (1) hay que invertir la
 * dirección (más días primero = fecha MÁS antigua primero), y (2) una
 * orden ya entregada o cancelada no debería aparecer "primero" solo
 * porque ingresó hace mucho — ya no está esperando en el taller, así que
 * siempre se manda al final sin importar qué tan vieja sea su fecha de
 * ingreso (antes de este cambio, una entrega antigua sí se colaba
 * primero, que es justo lo que se reportó como "no muestra primero los
 * que llevan más tiempo en el taller").
 */
function sortByDaysInShop<T extends { status: RepairStatus; entryDate: Date }>(
  rows: T[],
  dir: "asc" | "desc" | undefined,
): T[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    const aOut = NOT_IN_SHOP.includes(a.status);
    const bOut = NOT_IN_SHOP.includes(b.status);
    if (aOut !== bOut) return aOut ? 1 : -1;
    const diff = a.entryDate.getTime() - b.entryDate.getTime();
    return dir === "asc" ? -diff : diff;
  });
  return sorted;
}

@Injectable()
export class RepairOrdersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private mail: MailService,
    private storage: StorageService,
  ) {}

  /**
   * Un Técnico solo puede ver y trabajar las reparaciones que un
   * Administrador o Gerente le asignaron explícitamente (RepairOrder.
   * technicianId === su propio id) — nunca las de otro técnico ni las que
   * todavía no tienen técnico asignado. Administrador y Gerente no tienen
   * esta restricción (no-op para ellos). Público y reutilizado por otros
   * módulos (diagnósticos, bitácora, repuestos, pagos, garantías,
   * documentos, fotos) antes de tocar cualquier recurso de una orden
   * específica — la misma regla aplica a la orden y a todo lo que cuelga
   * de ella.
   */
  async assertTechnicianAccess(user: AuthenticatedUser, orderId: number): Promise<void> {
    if (user.roleName !== "Técnico") return;

    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
      select: { technicianId: true },
    });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    if (order.technicianId !== user.id) {
      throw new ForbiddenException("No tienes esta reparación asignada");
    }
  }

  async create(dto: CreateRepairOrderDto, actingUserId: number) {
    if (!dto.deviceId && !dto.newDevice) {
      throw new BadRequestException(
        "Debes indicar un equipo existente (deviceId) o los datos de un equipo nuevo (newDevice)",
      );
    }
    if (dto.deviceId && dto.newDevice) {
      throw new BadRequestException(
        "Envía solo uno: deviceId (equipo ya registrado) o newDevice (equipo nuevo), no ambos",
      );
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) {
      throw new NotFoundException("El cliente indicado no existe");
    }

    if (dto.deviceId) {
      const device = await this.prisma.device.findUnique({
        where: { id: dto.deviceId },
      });
      if (!device) {
        throw new NotFoundException("El equipo indicado no existe");
      }
      if (device.customerId !== dto.customerId) {
        throw new BadRequestException(
          "El equipo indicado no pertenece a este cliente",
        );
      }
    }

    const order = await this.prisma.$transaction(async (tx) => {
      let deviceId = dto.deviceId;

      if (dto.newDevice) {
        const newDevice = await tx.device.create({
          data: { ...dto.newDevice, customerId: dto.customerId },
        });
        deviceId = newDevice.id;
      }

      // orderCode depende del id autogenerado, así que se crea primero con
      // un valor temporal único y se corrige en la misma transacción.
      const created = await tx.repairOrder.create({
        data: {
          orderCode: `TEMP-${Date.now()}`,
          customerId: dto.customerId,
          deviceId: deviceId!,
          technicianId: dto.technicianId,
          chargerReceived: dto.chargerReceived ?? false,
          batteryReceived: dto.batteryReceived ?? false,
          keyboardReceived: dto.keyboardReceived ?? false,
          mouseReceived: dto.mouseReceived ?? false,
          physicalCondition: dto.physicalCondition,
          accessoriesNotes: dto.accessoriesNotes,
          devicePasswordEncrypted: dto.devicePassword
            ? encryptSecret(dto.devicePassword)
            : undefined,
          entryReason: dto.entryReason,
          reportedIssue: dto.reportedIssue,
          faultCategory: dto.faultCategory,
          notes: dto.notes,
          status: RepairStatus.RECEIVED,
        },
      });

      // Código visible al cliente, ej. "C11061" — 'C' + id, consistente con
      // el formato ya usado en el histórico del Excel (ver Fase 1).
      const withCode = await tx.repairOrder.update({
        where: { id: created.id },
        data: { orderCode: `C${created.id}` },
      });

      await tx.repairStatusHistory.create({
        data: {
          repairOrderId: created.id,
          previousStatus: null,
          newStatus: RepairStatus.RECEIVED,
          userId: actingUserId,
          notes: "Ingreso inicial del equipo",
        },
      });

      return withCode;
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "RepairOrder",
      entityId: order.id,
      newValue: { orderCode: order.orderCode, customerId: order.customerId },
    });

    const full = await this.findOne(order.id);

    await this.mail.sendOrderReceived({
      repairOrderId: full.id,
      to: full.customer.email,
      customerName: full.customer.fullName,
      orderCode: full.orderCode,
      deviceLabel: `${full.device.brand?.name ?? ""} ${full.device.model ?? ""}`.trim(),
      reportedIssue: full.reportedIssue,
    });

    return full;
  }

  /**
   * Búsqueda / listado. `search` cubre el caso de uso más común de la
   * sección 25 (búsqueda global) para esta fase: encontrar una orden por su
   * código, por el nombre del cliente o por el serial del equipo. El resto
   * de la búsqueda global (repuestos, pagos, cotizaciones...) se completa
   * en fases posteriores cuando esos módulos existan.
   */
  async findAll(
    params: {
      search?: string;
      status?: RepairStatus;
      technicianId?: number;
      pendingBalance?: boolean;
      customerId?: number;
      page?: number;
      pageSize?: number;
      sortBy?: string;
      sortDir?: "asc" | "desc";
    },
    actingUser: AuthenticatedUser,
  ) {
    const where: Prisma.RepairOrderWhereInput = { recordStatus: "ACTIVE" };

    if (params.status) {
      where.status = params.status;
    }
    if (params.customerId) {
      where.customerId = params.customerId;
    }
    // Un Técnico solo ve lo que le asignaron — se ignora cualquier
    // technicianId que haya venido en la consulta, nunca se le deja
    // "espiar" el trabajo de otro técnico cambiando el parámetro.
    if (actingUser.roleName === "Técnico") {
      where.technicianId = actingUser.id;
    } else if (params.technicianId) {
      where.technicianId = params.technicianId;
    }
    if (params.search) {
      const raw = params.search.trim();
      const codeGuess = raw.toUpperCase().startsWith("C") ? raw.toUpperCase() : `C${raw}`;
      const normalizedTerm = normalizeName(raw);

      where.OR = [
        { orderCode: { equals: codeGuess } },
        { orderCode: { contains: raw, mode: "insensitive" } },
        { customer: { normalizedName: { contains: normalizedTerm } } },
        { device: { serialNumber: { contains: raw, mode: "insensitive" } } },
      ];
    }

    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? params.pageSize : 20;
    const include = {
      customer: { select: { id: true, fullName: true, phone: true } },
      device: { select: { id: true, model: true, serialNumber: true } },
      technician: { select: { id: true, fullName: true } },
      // Solo la transición más reciente a "listo para entrega" — no existe
      // un campo propio para esa fecha (a diferencia de deliveryDate), así
      // que se calcula de la bitácora de cambios de estado. Sirve para
      // resaltar en la lista los equipos que llevan varios días listos sin
      // que el cliente los reclame (ver mapListItem/RepairOrdersPage).
      statusHistory: {
        where: { newStatus: "READY_FOR_PICKUP" as const },
        orderBy: { changedAt: "desc" as const },
        take: 1,
        select: { changedAt: true },
      },
    } satisfies Prisma.RepairOrderInclude;

    // Aplana statusHistory (solo existe en el include para calcular esta
    // fecha) a un campo plano — así el frontend no necesita saber cómo se
    // calculó, y la forma de la respuesta no cambia si mañana se agrega un
    // campo propio para esto.
    function mapListItem<T extends { statusHistory: { changedAt: Date }[] }>(order: T) {
      const { statusHistory, ...rest } = order;
      return { ...rest, readyForPickupSince: statusHistory[0]?.changedAt ?? null };
    }

    const orderBy = buildOrderBy(params.sortBy, params.sortDir);
    const sortByDays = params.sortBy === "daysInShop";

    if (!params.pendingBalance && !sortByDays) {
      const [rows, total] = await Promise.all([
        this.prisma.repairOrder.findMany({
          where,
          include,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.prisma.repairOrder.count({ where }),
      ]);
      return { data: rows.map(mapListItem), total, page, pageSize };
    }

    // "Días en taller" no se puede paginar en la base de datos: hay que
    // traer todas las filas que matchean, ordenarlas en memoria con
    // sortByDaysInShop (que manda las entregadas/canceladas al final sin
    // importar su entryDate) y recién ahí recortar la página pedida.
    if (sortByDays && !params.pendingBalance) {
      const allMatching = await this.prisma.repairOrder.findMany({ where, include });
      const sorted = sortByDaysInShop(allMatching, params.sortDir);
      const total = sorted.length;
      const start = (page - 1) * pageSize;
      const data = sorted.slice(start, start + pageSize).map(mapListItem);
      return { data, total, page, pageSize };
    }

    // El saldo (totalValue - paidAmount) es una comparación entre dos
    // columnas de la misma fila, que Prisma no puede expresar en su `where`
    // tipado (solo vía SQL crudo) — como el taller maneja a lo sumo unos
    // pocos cientos de órdenes activas a la vez, es más simple traer todas
    // las que matchean el resto de los filtros y filtrar/paginar por saldo
    // en memoria. El orden pedido (orderBy) se mantiene: filter() conserva
    // el orden de entrada, así que ordenar antes de filtrar es suficiente.
    const allMatching = await this.prisma.repairOrder.findMany({
      where,
      include,
      orderBy,
    });
    let withPendingBalance = allMatching.filter((o) =>
      o.totalValue.minus(o.paidAmount).greaterThan(0),
    );
    if (sortByDays) {
      withPendingBalance = sortByDaysInShop(withPendingBalance, params.sortDir);
    }
    const total = withPendingBalance.length;
    const start = (page - 1) * pageSize;
    const data = withPendingBalance.slice(start, start + pageSize).map(mapListItem);
    return { data, total, page, pageSize };
  }

  async findOne(id: number) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    return withBalance(order);
  }

  async findByCode(orderCode: string) {
    const normalized = orderCode.toUpperCase().startsWith("C")
      ? orderCode.toUpperCase()
      : `C${orderCode}`;
    const order = await this.prisma.repairOrder.findUnique({
      where: { orderCode: normalized },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    return withBalance(order);
  }

  async update(id: number, dto: UpdateRepairOrderDto, actingUserId: number) {
    await this.ensureExists(id);

    const order = await this.prisma.repairOrder.update({
      where: { id },
      data: {
        ...dto,
        deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : undefined,
        estimatedDeliveryDate: dto.estimatedDeliveryDate ? new Date(dto.estimatedDeliveryDate) : undefined,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "UPDATE",
      entityType: "RepairOrder",
      entityId: id,
      newValue: dto,
    });

    return this.findOne(order.id);
  }

  /**
   * Cambia el estado y deja constancia en RepairStatusHistory (estado
   * anterior, estado nuevo, fecha, usuario, observación — sección 7 del
   * brief). No se valida una máquina de estados estricta en esta fase (el
   * MVP definido en la Fase 1 prioriza flexibilidad); si más adelante el
   * negocio pide restringir transiciones inválidas, se agrega aquí.
   */
  async updateStatus(id: number, dto: UpdateStatusDto, actingUserId: number) {
    const current = await this.ensureExists(id);

    const [order] = await this.prisma.$transaction([
      this.prisma.repairOrder.update({
        where: { id },
        data: { status: dto.newStatus },
      }),
      this.prisma.repairStatusHistory.create({
        data: {
          repairOrderId: id,
          previousStatus: current.status,
          newStatus: dto.newStatus,
          userId: actingUserId,
          notes: dto.notes,
        },
      }),
    ]);

    await this.audit.log({
      userId: actingUserId,
      action: "STATUS_CHANGE",
      entityType: "RepairOrder",
      entityId: id,
      previousValue: { status: current.status },
      newValue: { status: order.status },
    });

    if (dto.newStatus === RepairStatus.DELIVERED) {
      await this.generateWarrantiesOnDelivery(id, actingUserId);
    }

    const full = await this.findOne(id);

    if (dto.newStatus === RepairStatus.READY_FOR_PICKUP) {
      await this.mail.sendOrderReady({
        repairOrderId: full.id,
        to: full.customer.email,
        customerName: full.customer.fullName,
        orderCode: full.orderCode,
        deviceLabel: `${full.device.brand?.name ?? ""} ${full.device.model ?? ""}`.trim(),
        balance: formatCurrency(full.balance),
      });
    }

    return full;
  }

  async assignTechnician(id: number, dto: AssignTechnicianDto, actingUserId: number) {
    await this.ensureExists(id);

    const technician = await this.prisma.user.findUnique({
      where: { id: dto.technicianId },
    });
    if (!technician || technician.status !== "ACTIVE") {
      throw new NotFoundException("El técnico indicado no existe o está inactivo");
    }

    await this.prisma.repairOrder.update({
      where: { id },
      data: { technicianId: dto.technicianId },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "ASSIGN_TECHNICIAN",
      entityType: "RepairOrder",
      entityId: id,
      newValue: { technicianId: dto.technicianId },
    });

    return this.findOne(id);
  }

  async addProcedure(id: number, dto: AddProcedureDto, actingUserId: number) {
    await this.ensureExists(id);

    const procedure = await this.prisma.repairProcedure.create({
      data: { repairOrderId: id, description: dto.description },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "ADD_PROCEDURE",
      entityType: "RepairOrder",
      entityId: id,
      newValue: { description: dto.description },
    });

    return procedure;
  }

  /**
   * Revela la contraseña del equipo en texto plano — SOLO para roles
   * autorizados (ver @Roles() en el controller) y queda auditado el acceso,
   * no solo la escritura, porque leer un dato sensible también es una
   * operación que debe dejar rastro (sección 26/32 del brief).
   */
  async revealDevicePassword(id: number, actingUserId: number) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id },
      select: { devicePasswordEncrypted: true },
    });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    if (!order.devicePasswordEncrypted) {
      return { password: null };
    }

    await this.audit.log({
      userId: actingUserId,
      action: "REVEAL_DEVICE_PASSWORD",
      entityType: "RepairOrder",
      entityId: id,
    });

    return { password: decryptSecret(order.devicePasswordEncrypted) };
  }

  /**
   * Purga la contraseña una vez entregado el equipo — mecanismo explícito
   * pedido en la sección 32 del brief, no solo cifrado sino también
   * eliminación cuando ya no hace falta.
   */
  async purgeDevicePassword(id: number, actingUserId: number) {
    await this.ensureExists(id);

    await this.prisma.repairOrder.update({
      where: { id },
      data: { devicePasswordEncrypted: null },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "PURGE_DEVICE_PASSWORD",
      entityType: "RepairOrder",
      entityId: id,
    });

    return { message: "Contraseña del equipo eliminada" };
  }

  /**
   * Firma digital del cliente al recibir el equipo — agiliza la entrega y
   * ahorra papel (antes era una línea en blanco en el PDF que había que
   * imprimir y firmar a mano). Una sola firma por orden: volver a firmar
   * sobrescribe la anterior y borra el archivo viejo de Storage para no
   * dejar basura acumulándose (no se conserva historial de firmas
   * previas, a diferencia de las fotos — no tiene el mismo valor
   * probatorio conservar un intento fallido o una firma de prueba).
   *
   * Compartido entre dos rutas de entrada: el personal (setSignature,
   * con auditoría) y el propio cliente firmando desde el portal
   * (setSignatureByCustomer, ver CustomerPortalService.signMyOrder —
   * sin auditoría porque un cliente no es un User del sistema, no hay a
   * quién atribuirle la entrada en AuditLog; la evidencia de cuándo
   * ocurrió queda en customerSignatureDate).
   */
  private async uploadSignature(id: number, file: Express.Multer.File) {
    const order = await this.ensureExists(id);

    if (!file) {
      throw new BadRequestException("Sube la imagen de la firma");
    }

    const uploaded = await this.storage.upload(file, `repair-orders/${id}/signature`);

    await this.prisma.repairOrder.update({
      where: { id },
      data: {
        customerSignatureUrl: uploaded.publicUrl,
        customerSignatureDate: new Date(),
      },
    });

    if (order.customerSignatureUrl) {
      await this.storage.remove(this.storage.pathFromPublicUrl(order.customerSignatureUrl));
    }

    return this.findOne(id);
  }

  async setSignature(id: number, file: Express.Multer.File, actingUserId: number) {
    const result = await this.uploadSignature(id, file);

    await this.audit.log({
      userId: actingUserId,
      action: "SET_SIGNATURE",
      entityType: "RepairOrder",
      entityId: id,
    });

    return result;
  }

  setSignatureByCustomer(id: number, file: Express.Multer.File) {
    return this.uploadSignature(id, file);
  }

  async clearSignature(id: number, actingUserId: number) {
    const order = await this.ensureExists(id);

    if (order.customerSignatureUrl) {
      await this.storage.remove(this.storage.pathFromPublicUrl(order.customerSignatureUrl));
    }

    await this.prisma.repairOrder.update({
      where: { id },
      data: { customerSignatureUrl: null, customerSignatureDate: null },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CLEAR_SIGNATURE",
      entityType: "RepairOrder",
      entityId: id,
    });

    return this.findOne(id);
  }

  /**
   * Corrige órdenes afectadas por un bug ya corregido: convertir una
   * cotización aprobada SOBRESCRIBÍA totalValue en vez de sumarlo (ver
   * QuotationsService.convert), así que una orden con más de una
   * cotización convertida antes de esa corrección quedó con el total de
   * solo la última conversión. Se recalcula como la suma de TODAS las
   * cotizaciones convertidas de la orden — es una acción explícita, no
   * automática, porque si el total actual incluye algo fuera de una
   * cotización (ej. una orden migrada del Excel con un valor propio) esto
   * lo reemplazaría; el llamador (ver controller) debe confirmar con la
   * persona antes de aplicarla.
   */
  async recalculateTotal(id: number, actingUserId: number) {
    const order = await this.ensureExists(id);

    const { _sum } = await this.prisma.customerQuotation.aggregate({
      where: { sourceOrderId: id, status: QuotationStatus.CONVERTED },
      _sum: { total: true },
    });
    const recalculatedTotal = _sum.total ?? new Prisma.Decimal(0);

    await this.prisma.repairOrder.update({
      where: { id },
      data: { totalValue: recalculatedTotal },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "RECALCULATE_TOTAL",
      entityType: "RepairOrder",
      entityId: id,
      previousValue: { totalValue: order.totalValue },
      newValue: { totalValue: recalculatedTotal },
    });

    return this.findOne(id);
  }

  /**
   * Descuenta `amount` de totalValue con un motivo obligatorio — para
   * cuando el total cobrado incluye algo que no tiene (o ya no tiene) una
   * fila propia de RepairPart/RepairService que quitar con su propio
   * `adjustTotal` (ver RepairPartsService.remove()/RepairServicesService.
   * remove()). El caso típico: una cotización convertida ANTES de que se
   * corrigiera el bug que no creaba RepairService para ítems tipo
   * LABOR/OTHER (ver QuotationsService.convert) — su precio quedó sumado
   * al total sin ningún registro que lo represente en la orden, así que
   * no hay nada que "quitar", solo el total a corregir a mano. Mismo
   * criterio de restricción que recalculateTotal: toca un total
   * financiero directamente, sin el respaldo habitual de una cotización o
   * un repuesto/servicio real.
   */
  async adjustTotal(id: number, dto: AdjustOrderTotalDto, actingUserId: number) {
    const order = await this.ensureExists(id);

    const newTotal = order.totalValue.minus(dto.amount);
    if (newTotal.lessThan(0)) {
      throw new BadRequestException(
        "Ese descuento dejaría el total de la orden en negativo",
      );
    }

    await this.prisma.repairOrder.update({
      where: { id },
      data: { totalValue: newTotal },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "ADJUST_TOTAL",
      entityType: "RepairOrder",
      entityId: id,
      previousValue: { totalValue: order.totalValue },
      newValue: { totalValue: newTotal, discountedAmount: dto.amount, reason: dto.reason },
    });

    return this.findOne(id);
  }

  /**
   * Al entregar el equipo (sección 17 del brief): genera automáticamente
   * la garantía de cada repuesto/servicio usado que tenga
   * Product.warrantyMonths/Service.warrantyMonths configurado — sin que
   * nadie tenga que acordarse de crearla a mano en la pestaña Garantía.
   * `deliveryDate` se fija a "ahora" en cada entrega (si la orden se
   * reabre y se vuelve a entregar, cuenta como una entrega nueva: un
   * repuesto agregado en esa segunda vuelta debe empezar a contar su
   * garantía desde ESA entrega, no desde la primera).
   *
   * Un repuesto/servicio que ya tiene su garantía generada (constraint
   * @unique en Warranty.repairPartId/repairServiceId) no se vuelve a
   * procesar — así una orden que pasa por DELIVERED más de una vez nunca
   * duplica la garantía de lo que ya se entregó antes, solo cubre lo
   * nuevo. Un repuesto/servicio sin warrantyMonths configurado
   * simplemente no genera nada — nunca se inventa una garantía que el
   * catálogo no tiene.
   */
  private async generateWarrantiesOnDelivery(orderId: number, actingUserId: number) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id: orderId },
      include: {
        partsUsed: {
          include: { product: { select: { description: true, warrantyMonths: true } } },
        },
        servicesUsed: {
          include: { service: { select: { name: true, warrantyMonths: true } } },
        },
      },
    });
    if (!order) {
      return;
    }

    const deliveryDate = new Date();
    await this.prisma.repairOrder.update({
      where: { id: orderId },
      data: { deliveryDate },
    });

    function endDateFor(months: number) {
      const end = new Date(deliveryDate);
      end.setMonth(end.getMonth() + months);
      return end;
    }

    const toCreate: Prisma.WarrantyCreateManyInput[] = [];

    for (const part of order.partsUsed) {
      // Un repuesto ad-hoc (sin Product detrás) no tiene de dónde sacar
      // warrantyMonths, así que nunca genera garantía automática — mismo
      // criterio que un servicio de mano de obra sin catálogo, abajo.
      const months = part.product?.warrantyMonths;
      if (!months || months <= 0) continue;
      toCreate.push({
        repairOrderId: orderId,
        repairPartId: part.id,
        deliveryDate,
        warrantyStartDate: deliveryDate,
        warrantyEndDate: endDateFor(months),
        coverageDescription: `Repuesto: ${part.product!.description}`,
        status: WarrantyStatus.ACTIVE,
      });
    }

    for (const svc of order.servicesUsed) {
      const months = svc.service?.warrantyMonths;
      if (!months || months <= 0) continue;
      toCreate.push({
        repairOrderId: orderId,
        repairServiceId: svc.id,
        deliveryDate,
        warrantyStartDate: deliveryDate,
        warrantyEndDate: endDateFor(months),
        coverageDescription: `Servicio: ${svc.service!.name}`,
        status: WarrantyStatus.ACTIVE,
      });
    }

    if (toCreate.length === 0) {
      return;
    }

    // skipDuplicates: si por lo que sea un repuesto/servicio ya tenía
    // garantía (reentrega), el índice único la descarta en vez de tumbar
    // toda la operación.
    const { count } = await this.prisma.warranty.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
    if (count === 0) {
      return;
    }

    await this.audit.log({
      userId: actingUserId,
      action: "AUTO_CREATE",
      entityType: "Warranty",
      entityId: orderId,
      newValue: { repairOrderId: orderId, count },
    });
  }

  private async ensureExists(id: number) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) {
      throw new NotFoundException("Orden de reparación no encontrada");
    }
    return order;
  }
}
