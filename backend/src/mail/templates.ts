/**
 * Envoltorio HTML común a los 3 correos — estilos en línea a propósito
 * (Gmail/Outlook/etc. ignoran o recortan <style> en el <head> de un
 * correo, así que cualquier CSS que importe de verdad tiene que ir
 * inline). Nada de imágenes ni fuentes externas: se mantiene simple para
 * que se vea igual de bien en cualquier cliente de correo.
 *
 * `businessName` lo pasa MailService (desde BusinessSettingsService) —
 * no se importa como constante aquí para que un cambio en la página de
 * Configuración se refleje en el próximo correo sin redesplegar nada.
 */
export function emailLayout(title: string, bodyHtml: string, businessName: string): string {
  return `
<!doctype html>
<html lang="es">
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="background-color:#111827;padding:20px 28px;">
                <span style="color:#ffffff;font-size:15px;font-weight:bold;letter-spacing:0.3px;">${businessName}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 16px;font-size:18px;color:#111827;">${title}</h1>
                <div style="font-size:14px;line-height:1.6;color:#374151;">${bodyHtml}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:#f9fafb;border-top:1px solid #e5e7eb;">
                <p style="margin:0;font-size:11px;color:#9ca3af;">
                  Este es un mensaje automático de ${businessName} — no respondas a este correo.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function portalButton(url: string, label: string): string {
  return actionButton(url, label, "#2563eb");
}

// Verde de WhatsApp — distingue a simple vista el botón que abre un chat
// (sale del correo hacia otra app) del botón que lleva al portal propio.
export function whatsappButton(url: string, label: string): string {
  return actionButton(url, label, "#25d366");
}

function actionButton(url: string, label: string, color: string): string {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px;">
      <tr>
        <td style="background-color:${color};border-radius:6px;">
          <a href="${url}" style="display:inline-block;padding:10px 20px;font-size:14px;color:#ffffff;text-decoration:none;font-weight:bold;">
            ${label}
          </a>
        </td>
      </tr>
    </table>`;
}

export function orderReceivedEmail(params: {
  customerName: string;
  orderCode: string;
  deviceLabel: string;
  reportedIssue: string;
  portalUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, orderCode, deviceLabel, reportedIssue, portalUrl, businessName } = params;
  const body = `
    <p>Hola ${customerName},</p>
    <p>Confirmamos que recibimos tu equipo <strong>${deviceLabel}</strong> en el taller, bajo la orden <strong>${orderCode}</strong>.</p>
    <p><strong>Falla reportada:</strong> ${reportedIssue}</p>
    <p>Te avisaremos por este mismo medio cuando tengamos una cotización lista o cuando el equipo esté listo para recoger.</p>
    ${portalButton(portalUrl, "Ver el estado de mi reparación")}
  `;
  return {
    subject: `Recibimos tu equipo — Orden ${orderCode}`,
    html: emailLayout("Equipo recibido", body, businessName),
  };
}

export function quotationSentEmail(params: {
  customerName: string;
  quotationNumber: string;
  total: string;
  portalUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, quotationNumber, total, portalUrl, businessName } = params;
  const body = `
    <p>Hola ${customerName},</p>
    <p>Tu cotización <strong>${quotationNumber}</strong> ya está lista, por un total de <strong>${total}</strong>.</p>
    <p>Ingresa al portal para ver el detalle y aprobarla o rechazarla.</p>
    ${portalButton(portalUrl, "Ver mi cotización")}
  `;
  return {
    subject: `Tu cotización ${quotationNumber} está lista`,
    html: emailLayout("Cotización lista", body, businessName),
  };
}

export function orderReadyEmail(params: {
  customerName: string;
  orderCode: string;
  deviceLabel: string;
  balance: string;
  portalUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, orderCode, deviceLabel, balance, portalUrl, businessName } = params;
  const balanceLine =
    Number(balance) > 0
      ? `<p><strong>Saldo pendiente:</strong> ${balance}</p>`
      : "";
  const body = `
    <p>Hola ${customerName},</p>
    <p>Tu equipo <strong>${deviceLabel}</strong> (orden <strong>${orderCode}</strong>) ya está listo para que pases a recogerlo.</p>
    ${balanceLine}
    ${portalButton(portalUrl, "Ver el detalle de mi orden")}
  `;
  return {
    subject: `Tu equipo está listo — Orden ${orderCode}`,
    html: emailLayout("Equipo listo para entrega", body, businessName),
  };
}

/**
 * Seguimiento a los 3 días de la entrega (ver FollowUpsService) — pregunta
 * cómo le fue con las pruebas y deja un acceso directo a WhatsApp por si
 * algo falló. `whatsappUrl` ya viene con el mensaje prellenado armado por
 * MailService, igual criterio que el botón de WhatsApp del sitio público.
 */
export function followUpTestCheckEmail(params: {
  customerName: string;
  orderCode: string;
  deviceLabel: string;
  whatsappUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, orderCode, deviceLabel, whatsappUrl, businessName } = params;
  const body = `
    <p>Hola ${customerName},</p>
    <p>Ya pasaron unos días desde que te entregamos tu equipo <strong>${deviceLabel}</strong> (orden <strong>${orderCode}</strong>) y queremos saber cómo te ha ido.</p>
    <p>¿Todo ha funcionado bien en las pruebas que has hecho en casa? Si notas cualquier dificultad relacionada con la reparación, escríbenos por WhatsApp y lo revisamos.</p>
    ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
  `;
  return {
    subject: `¿Cómo te ha ido con tu equipo? — Orden ${orderCode}`,
    html: emailLayout("¿Cómo va todo?", body, businessName),
  };
}

/**
 * Oferta de mantenimiento preventivo a los 6 y 12 meses de la entrega (ver
 * FollowUpsService) — mismo texto para ambos hitos, solo cambia la frase
 * de tiempo transcurrido.
 */
export function followUpMaintenanceEmail(params: {
  customerName: string;
  deviceLabel: string;
  months: 6 | 12;
  whatsappUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, deviceLabel, months, whatsappUrl, businessName } = params;
  const elapsed = months === 12 ? "un año" : "6 meses";
  const body = `
    <p>Hola ${customerName},</p>
    <p>Ya se cumplió ${elapsed} desde la última reparación de tu equipo <strong>${deviceLabel}</strong>.</p>
    <p>Un mantenimiento preventivo periódico — limpieza interna, cambio de pasta térmica y revisión de batería y ventiladores — ayuda a alargar la vida útil del equipo y a detectar fallas antes de que se presenten.</p>
    <p>Si quieres agendar un mantenimiento, escríbenos por WhatsApp.</p>
    ${whatsappButton(whatsappUrl, "Agendar mantenimiento")}
  `;
  return {
    subject: `Mantenimiento preventivo para tu ${deviceLabel}`,
    html: emailLayout("Mantenimiento preventivo", body, businessName),
  };
}

/**
 * Recordatorio a los 3 días de que el equipo quedó "listo para entrega"
 * sin que el cliente lo haya recogido (ver FollowUpsService) — pide que
 * coordine la entrega por WhatsApp, en vez de solo repetir el aviso de
 * "tu equipo está listo" que ya recibió (ver orderReadyEmail).
 */
export function followUpPickupReminderEmail(params: {
  customerName: string;
  orderCode: string;
  deviceLabel: string;
  whatsappUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, orderCode, deviceLabel, whatsappUrl, businessName } = params;
  const body = `
    <p>Hola ${customerName},</p>
    <p>Tu equipo <strong>${deviceLabel}</strong> (orden <strong>${orderCode}</strong>) sigue listo para entrega desde hace unos días.</p>
    <p>Para coordinar el día y la hora de la entrega, escríbenos por WhatsApp.</p>
    ${whatsappButton(whatsappUrl, "Coordinar entrega por WhatsApp")}
  `;
  return {
    subject: `Tu equipo sigue esperando que lo recojas — Orden ${orderCode}`,
    html: emailLayout("Coordina la entrega de tu equipo", body, businessName),
  };
}

/**
 * Recordatorio a los 7 días de la entrega si quedó saldo pendiente por
 * pagar (ver FollowUpsService) — solo para órdenes ya entregadas: no
 * aplica mientras el equipo sigue en el taller.
 */
export function followUpBalanceReminderEmail(params: {
  customerName: string;
  orderCode: string;
  deviceLabel: string;
  balance: string;
  whatsappUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { customerName, orderCode, deviceLabel, balance, whatsappUrl, businessName } = params;
  const body = `
    <p>Hola ${customerName},</p>
    <p>Tu equipo <strong>${deviceLabel}</strong> (orden <strong>${orderCode}</strong>) ya está contigo, pero quedó un saldo pendiente de <strong>${balance}</strong>.</p>
    <p>Para coordinar el pago, escríbenos por WhatsApp.</p>
    ${whatsappButton(whatsappUrl, "Coordinar pago por WhatsApp")}
  `;
  return {
    subject: `Saldo pendiente de tu orden ${orderCode}`,
    html: emailLayout("Tienes un saldo pendiente", body, businessName),
  };
}

/**
 * A diferencia de todos los correos de arriba (van AL cliente), este es
 * para el taller mismo: avisa que un cliente acaba de aprobar o rechazar
 * una cotización desde el portal, para que alguien del personal actúe
 * (convertir en orden si fue aprobada, o simplemente enterarse si fue
 * rechazada) sin tener que estar revisando el panel a cada rato.
 */
export function quotationRespondedEmail(params: {
  quotationNumber: string;
  customerName: string;
  total: string;
  approved: boolean;
  adminUrl: string;
  businessName: string;
}): { subject: string; html: string } {
  const { quotationNumber, customerName, total, approved, adminUrl, businessName } = params;
  const verb = approved ? "aprobó" : "rechazó";
  const body = `
    <p>${customerName} ${verb} la cotización <strong>${quotationNumber}</strong> (${total}) desde el portal.</p>
    ${approved ? "<p>Puedes convertirla en orden de reparación cuando esté lista.</p>" : ""}
    ${portalButton(adminUrl, "Ver la cotización")}
  `;
  return {
    subject: `Cotización ${quotationNumber} ${approved ? "aprobada" : "rechazada"} por el cliente`,
    html: emailLayout(`Cotización ${approved ? "aprobada" : "rechazada"}`, body, businessName),
  };
}
