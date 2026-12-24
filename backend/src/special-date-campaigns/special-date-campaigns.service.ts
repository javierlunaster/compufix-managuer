import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { MailService } from "../mail/mail.service";
import { AuditService } from "../audit/audit.service";
import { BusinessSettingsService } from "../business-settings/business-settings.service";
import { emailLayout } from "../mail/templates";
import { SPECIAL_DATE_CAMPAIGNS, findCampaign } from "./special-dates";

// Pausa entre envíos sucesivos para no pasarse del límite de tasa de Resend
// (el plan gratuito permite pocas solicitudes por segundo) — un saludo
// masivo nunca es tan urgente como para arriesgarse a que la mitad de los
// correos fallen por un 429.
const SEND_DELAY_MS = 350;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class SpecialDateCampaignsService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private audit: AuditService,
    private businessSettings: BusinessSettingsService,
  ) {}

  private async whatsappUrlFor(customerName: string): Promise<string> {
    const { whatsappNumber } = await this.businessSettings.getBrandingForDocuments();
    const message = `Hola, soy ${customerName}. Vi su mensaje y quería escribirles.`;
    return `https://wa.me/${whatsappNumber || ""}?text=${encodeURIComponent(message)}`;
  }

  /**
   * Lista las campañas disponibles con la fecha en que cae este año y si
   * ya se enviaron — para que la interfaz pueda avisar "ya enviada" en
   * vez de dejar que alguien la mande dos veces sin darse cuenta.
   */
  async list() {
    const now = new Date();
    const year = now.getFullYear();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [logs, customers] = await Promise.all([
      this.prisma.specialDateCampaignLog.findMany({ where: { year } }),
      this.prisma.customer.findMany({
        where: { status: "ACTIVE", email: { not: null } },
        select: { email: true },
      }),
    ]);
    // El `where` ya descarta null, pero no un correo vacío ("") — se
    // filtra acá en memoria, igual criterio que send() más abajo.
    const customersWithEmail = customers.filter((c) => !!c.email?.trim()).length;
    const logByKey = new Map(logs.map((l) => [l.campaignKey, l]));

    const campaigns = SPECIAL_DATE_CAMPAIGNS.map((c) => {
      const date = c.dateForYear(year);
      const log = logByKey.get(c.key);
      return {
        key: c.key,
        label: c.label,
        date: date.toISOString(),
        isPast: date.getTime() < todayMidnight.getTime(),
        sentThisYear: !!log,
        sentAt: log?.sentAt ?? null,
        sentCount: log?.sentCount ?? null,
        failedCount: log?.failedCount ?? null,
      };
    });

    return { campaigns, customersWithEmail };
  }

  /**
   * Vista previa del asunto/HTML con un nombre de ejemplo — para que el
   * administrador revise el mensaje antes de mandarlo a todos.
   */
  async preview(key: string) {
    const campaign = findCampaign(key);
    if (!campaign) {
      throw new NotFoundException("Campaña no encontrada");
    }
    const { businessName } = await this.businessSettings.getBrandingForDocuments();
    const customerName = "Cliente";
    const whatsappUrl = await this.whatsappUrlFor(customerName);
    const subject = campaign.subject(businessName);
    const html = emailLayout(
      campaign.label,
      campaign.bodyHtml({ customerName, businessName, whatsappUrl }),
      businessName,
    );
    return { subject, html };
  }

  /**
   * Envía la campaña a todos los clientes activos con correo registrado.
   * Si ya se envió este año, se rechaza a menos que `force` venga en true
   * (el administrador confirma explícitamente que quiere reenviarla) — así
   * un doble clic accidental en la interfaz nunca la manda dos veces.
   */
  async send(key: string, force: boolean, actingUserId: number) {
    const campaign = findCampaign(key);
    if (!campaign) {
      throw new NotFoundException("Campaña no encontrada");
    }

    const year = new Date().getFullYear();
    const existing = await this.prisma.specialDateCampaignLog.findUnique({
      where: { campaignKey_year: { campaignKey: key, year } },
    });
    if (existing && !force) {
      throw new BadRequestException(
        `La campaña "${campaign.label}" ya se envió este año (${existing.sentAt.toLocaleDateString("es-CO")}, ${existing.sentCount} correos). Vuelve a confirmar si de verdad quieres reenviarla.`,
      );
    }

    const { businessName } = await this.businessSettings.getBrandingForDocuments();
    const subject = campaign.subject(businessName);

    const customers = await this.prisma.customer.findMany({
      where: { status: "ACTIVE", email: { not: null } },
      select: { id: true, fullName: true, email: true },
    });

    let sent = 0;
    let failed = 0;
    for (const customer of customers) {
      if (!customer.email) continue; // el where ya lo filtra, pero TS no lo infiere
      const whatsappUrl = await this.whatsappUrlFor(customer.fullName);
      const html = emailLayout(
        campaign.label,
        campaign.bodyHtml({ customerName: customer.fullName, businessName, whatsappUrl }),
        businessName,
      );
      const result = await this.mail.sendRaw(customer.email, subject, html);
      if (result.ok) {
        sent++;
      } else {
        failed++;
      }
      await sleep(SEND_DELAY_MS);
    }

    const log = await this.prisma.specialDateCampaignLog.upsert({
      where: { campaignKey_year: { campaignKey: key, year } },
      create: { campaignKey: key, year, sentCount: sent, failedCount: failed, userId: actingUserId },
      update: { sentCount: sent, failedCount: failed, userId: actingUserId, sentAt: new Date() },
    });

    await this.audit.log({
      userId: actingUserId,
      action: "SEND",
      entityType: "SpecialDateCampaign",
      entityId: log.id,
      newValue: { campaignKey: key, year, sent, failed, total: customers.length },
    });

    return { sent, failed, total: customers.length };
  }
}
