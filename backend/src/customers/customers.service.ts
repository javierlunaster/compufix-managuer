import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { normalizeName } from "../common/utils/normalize-name.util";
import { normalizePhone } from "../common/utils/normalize-phone.util";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  /**
   * Antes de crear, busca clientes activos con el mismo nombre normalizado
   * (misma regla usada en el plan de migración del Excel, sección H). Si
   * encuentra coincidencias y el llamador no confirmó explícitamente que
   * quiere crear de todas formas, devuelve 409 con la lista de posibles
   * duplicados para que la interfaz le pregunte al usuario "¿es este mismo
   * cliente?" en vez de crear un registro nuevo silenciosamente.
   */
  /**
   * A diferencia del nombre (dos personas distintas pueden llamarse igual,
   * de ahí que ese chequeo se pueda saltar con confirmCreateDespiteDuplicate),
   * dos clientes ACTIVOS con el MISMO documento nunca es correcto — el
   * portal de clientes entra con documento como usuario y toma el primero
   * que encuentra (ver CustomerPortalService.login), así que un duplicado
   * real deja al segundo cliente sin poder entrar nunca a su propia cuenta.
   * Por eso este chequeo no tiene forma de saltarlo: si de verdad son dos
   * personas distintas, alguna de las dos tiene el documento mal digitado.
   * No se migra documentId a una restricción UNIQUE en la base de datos
   * todavía porque ya existen duplicados en producción (ver el informe de
   * mejoras) — habría que resolverlos primero o la migración fallaría al
   * desplegar.
   */
  private async ensureDocumentIdNotTaken(documentId: string | null | undefined, excludeId?: number) {
    const trimmed = documentId?.trim();
    if (!trimmed) return;

    const existing = await this.prisma.customer.findFirst({
      where: {
        documentId: trimmed,
        status: "ACTIVE",
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, fullName: true },
    });

    if (existing) {
      throw new ConflictException(
        `Ya existe un cliente activo con el documento ${trimmed}: ${existing.fullName}. Verifica el número — dos clientes no pueden compartir el mismo documento.`,
      );
    }
  }

  async create(dto: CreateCustomerDto, actingUserId: number) {
    const normalizedName = normalizeName(dto.fullName);

    if (!dto.confirmCreateDespiteDuplicate) {
      const possibleDuplicates = await this.prisma.customer.findMany({
        where: { normalizedName, status: "ACTIVE" },
        select: { id: true, fullName: true, phone: true, documentId: true },
      });

      if (possibleDuplicates.length > 0) {
        throw new ConflictException({
          message:
            "Ya existe al menos un cliente con un nombre muy similar. Si es una persona distinta, reenvía la creación con confirmCreateDespiteDuplicate=true.",
          possibleDuplicates,
        });
      }
    }

    await this.ensureDocumentIdNotTaken(dto.documentId);

    const customer = await this.prisma.customer.create({
      data: {
        fullName: dto.fullName,
        normalizedName,
        customerType: dto.customerType,
        documentId: dto.documentId,
        phone: dto.phone ? normalizePhone(dto.phone) : dto.phone,
        whatsapp: dto.whatsapp ? normalizePhone(dto.whatsapp) : dto.whatsapp,
        email: dto.email,
        address: dto.address,
        city: dto.city,
        notes: dto.notes,
      },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "CREATE",
      entityType: "Customer",
      entityId: customer.id,
      newValue: { fullName: customer.fullName, phone: customer.phone },
    });

    return customer;
  }

  /**
   * Búsqueda rápida por nombre, teléfono o documento (sección 5 del brief).
   * El nombre se compara contra normalizedName para que sea insensible a
   * mayúsculas y tildes, igual que la lógica de detección de duplicados.
   *
   * Paginado (`page`/`pageSize`) para la página de Clientes, que ya no trae
   * todo de una — pero el pageSize por defecto se queda en 50 (no en el
   * tamaño de página de esa pantalla) porque este mismo endpoint también lo
   * usan los autocompletados de cliente en Ventas/Cotizaciones/Nueva orden,
   * que esperan una lista corta de sugerencias, no una página navegable.
   */
  async search(term?: string, page = 1, pageSize = 50) {
    const where: Prisma.CustomerWhereInput = { status: "ACTIVE" };
    if (term && term.trim().length > 0) {
      const normalizedTerm = normalizeName(term);
      where.OR = [
        { normalizedName: { contains: normalizedTerm } },
        { phone: { contains: term } },
        { whatsapp: { contains: term } },
        { documentId: { contains: term } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: { fullName: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return { data, total, page, pageSize };
  }

  async findOne(id: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        devices: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" } },
      },
    });
    if (!customer) {
      throw new NotFoundException("Cliente no encontrado");
    }
    return customer;
  }

  async update(id: number, dto: UpdateCustomerDto, actingUserId: number) {
    const before = await this.findOne(id);

    if (dto.documentId !== undefined) {
      await this.ensureDocumentIdNotTaken(dto.documentId, id);
    }

    const data: Record<string, unknown> = { ...dto };
    if (dto.fullName) {
      data.normalizedName = normalizeName(dto.fullName);
    }
    if (dto.phone) {
      data.phone = normalizePhone(dto.phone);
    }
    if (dto.whatsapp) {
      data.whatsapp = normalizePhone(dto.whatsapp);
    }

    const customer = await this.prisma.customer.update({
      where: { id },
      data,
    });

    await this.audit.log({
      userId: actingUserId,
      action: "UPDATE",
      entityType: "Customer",
      entityId: id,
      previousValue: { fullName: before.fullName, phone: before.phone },
      newValue: { fullName: customer.fullName, phone: customer.phone },
    });

    return customer;
  }

  async deactivate(id: number, actingUserId: number) {
    await this.findOne(id);

    const customer = await this.prisma.customer.update({
      where: { id },
      data: { status: "INACTIVE" },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "DEACTIVATE",
      entityType: "Customer",
      entityId: id,
    });

    return customer;
  }

  async reactivate(id: number, actingUserId: number) {
    await this.findOne(id);

    const customer = await this.prisma.customer.update({
      where: { id },
      data: { status: "ACTIVE" },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "REACTIVATE",
      entityType: "Customer",
      entityId: id,
    });

    return customer;
  }
}
