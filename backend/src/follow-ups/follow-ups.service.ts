import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { EmailNotificationEvent, Prisma, RepairStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { MailService } from "../mail/mail.service";

const REPAIR_ORDER_INCLUDE = {
  customer: { select: { fullName: true, email: true } },
  device: { include: { brand: { select: { name: true } } } },
  // Ordenado por id desc: el primer renglón con newStatus = DELIVERED es
  // la entrega más reciente de esta orden — así se puede distinguir un
  // equipo que de verdad se reparó de uno entregado como "No reparado"
  // (ver `wasActuallyRepaired`), sin asumir que la entrega fue siempre la
  // última transición registrada.
  statusHistory: { orderBy: { id: "desc" as const } },
} satisfies Prisma.RepairOrderInclude;

type CandidateOrder = Prisma.RepairOrderGetPayload<{ include: typeof REPAIR_ORDER_INCLUDE }>;

function deviceLabelOf(order: CandidateOrder): string {
  return `${order.device.brand?.name ?? ""} ${order.device.model ?? ""}`.trim();
}

function wasActuallyRepaired(order: CandidateOrder): boolean {
  const lastDelivery = order.statusHistory.find((h) => h.newStatus === RepairStatus.DELIVERED);
  return lastDelivery?.previousStatus !== RepairStatus.NOT_REPAIRED;
}

/**
 * Mensajes automáticos de posventa (ver sección de notificaciones del
 * taller): un correo a los 3 días de la entrega preguntando cómo le fue
 * al cliente con las pruebas, y una oferta de mantenimiento preventivo a
 * los 6 y 12 meses. Corre una vez al día — cada hito se dispara dentro de
 * una ventana (no en un punto exacto) para que una caída temporal del
 * servidor no haga que un cliente se quede sin su mensaje, y la propia
 * tabla EmailNotification (ver MailService.logNotification) sirve de
 * registro de "ya enviado" para no duplicar envíos entre corridas.
 */
@Injectable()
export class FollowUpsService {
  private readonly logger = new Logger(FollowUpsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_9AM, { timeZone: "America/Bogota" })
  async runDailyCheck() {
    await this.sendTestCheckFollowUps();
    await this.sendMaintenanceFollowUps(6, EmailNotificationEvent.FOLLOWUP_MAINTENANCE_6M);
    await this.sendMaintenanceFollowUps(12, EmailNotificationEvent.FOLLOWUP_MAINTENANCE_12M);
  }

  /** Ventana de 3 a 10 días después de la entrega. */
  private async sendTestCheckFollowUps() {
    const windowEnd = daysAgo(3);
    const windowStart = daysAgo(10);

    const candidates = await this.prisma.repairOrder.findMany({
      where: {
        status: RepairStatus.DELIVERED,
        deliveryDate: { lte: windowEnd, gte: windowStart },
        emailNotifications: { none: { event: EmailNotificationEvent.FOLLOWUP_TEST_CHECK } },
      },
      include: REPAIR_ORDER_INCLUDE,
    });

    for (const order of candidates) {
      if (!wasActuallyRepaired(order)) continue;
      await this.mail.sendFollowUpTestCheck({
        repairOrderId: order.id,
        to: order.customer.email,
        customerName: order.customer.fullName,
        orderCode: order.orderCode,
        deviceLabel: deviceLabelOf(order),
      });
    }
    if (candidates.length > 0) {
      this.logger.log(`Seguimiento de 3 días: ${candidates.length} orden(es) procesada(s).`);
    }
  }

  /** Ventana de `months` meses a `months` meses + 14 días después de la entrega. */
  private async sendMaintenanceFollowUps(months: 6 | 12, event: EmailNotificationEvent) {
    const windowEnd = monthsAgo(months);
    const windowStart = daysAgo(months * 30 + 14);

    const candidates = await this.prisma.repairOrder.findMany({
      where: {
        status: RepairStatus.DELIVERED,
        deliveryDate: { lte: windowEnd, gte: windowStart },
        emailNotifications: { none: { event } },
      },
      include: REPAIR_ORDER_INCLUDE,
    });

    for (const order of candidates) {
      if (!wasActuallyRepaired(order)) continue;
      await this.mail.sendFollowUpMaintenance({
        repairOrderId: order.id,
        to: order.customer.email,
        customerName: order.customer.fullName,
        deviceLabel: deviceLabelOf(order),
        months,
      });
    }
    if (candidates.length > 0) {
      this.logger.log(
        `Seguimiento de mantenimiento (${months} meses): ${candidates.length} orden(es) procesada(s).`,
      );
    }
  }
}

function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

function monthsAgo(months: number): Date {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return date;
}
