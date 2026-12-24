/**
 * Fechas especiales de Colombia para las que el taller puede mandar un
 * saludo masivo a todos los clientes con correo registrado (ver
 * SpecialDateCampaignsService). El texto de cada una es una propuesta de
 * punto de partida, no un catálogo editable desde la interfaz todavía —
 * para cambiar el mensaje o agregar/quitar una fecha, se edita este
 * archivo directamente.
 */

import { whatsappButton } from "../mail/templates";

/** month: 0-11 (como Date), weekday: 0=domingo..6=sábado, nth: 1=primero, 2=segundo... */
function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): Date {
  const first = new Date(year, month, 1);
  const firstWeekday = first.getDay();
  const day = 1 + ((weekday - firstWeekday + 7) % 7) + (nth - 1) * 7;
  return new Date(year, month, day);
}

export type SpecialDateCampaign = {
  key: string;
  label: string;
  /** A qué día cae la fecha especial en un año dado (medianoche, hora local). */
  dateForYear: (year: number) => Date;
  subject: (businessName: string) => string;
  bodyHtml: (params: { customerName: string; businessName: string; whatsappUrl: string }) => string;
};

export const SPECIAL_DATE_CAMPAIGNS: SpecialDateCampaign[] = [
  {
    key: "anio_nuevo",
    label: "Año Nuevo",
    dateForYear: (year) => new Date(year, 0, 1),
    subject: (businessName) => `¡Feliz Año Nuevo de parte de ${businessName}! 🎉`,
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>Todo el equipo de <strong>${businessName}</strong> te desea un año nuevo lleno de bienestar y buenos proyectos.</p>
      <p>Gracias por confiar en nosotros este tiempo — seguimos aquí para lo que tu equipo necesite.</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
  {
    key: "reyes_magos",
    label: "Día de Reyes Magos",
    dateForYear: (year) => new Date(year, 0, 6),
    subject: () => "Feliz Día de Reyes 🎁",
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>En este Día de Reyes te deseamos un día muy especial en familia.</p>
      <p>Si algún regalo tecnológico necesita una revisión, o tienes dudas sobre un equipo nuevo, cuenta con <strong>${businessName}</strong>.</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
  {
    key: "dia_madre",
    label: "Día de la Madre",
    // Colombia: segundo domingo de mayo.
    dateForYear: (year) => nthWeekdayOfMonth(year, 4, 0, 2),
    subject: () => "Feliz Día de la Madre 💐",
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>En este Día de la Madre te enviamos un saludo muy especial de parte de todo el equipo de <strong>${businessName}</strong>.</p>
      <p>Gracias por confiarnos el cuidado de tus equipos.</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
  {
    key: "dia_padre",
    label: "Día del Padre",
    // Colombia: tercer domingo de junio.
    dateForYear: (year) => nthWeekdayOfMonth(year, 5, 0, 3),
    subject: () => "Feliz Día del Padre 👨‍👧",
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>En este Día del Padre te enviamos un saludo muy especial de parte de todo el equipo de <strong>${businessName}</strong>.</p>
      <p>Gracias por confiarnos el cuidado de tus equipos.</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
  {
    key: "amor_y_amistad",
    label: "Día del Amor y la Amistad",
    // Colombia: tercer sábado de septiembre.
    dateForYear: (year) => nthWeekdayOfMonth(year, 8, 6, 3),
    subject: () => "Feliz Día del Amor y la Amistad 💙",
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>En este Día del Amor y la Amistad queremos agradecerte por ser parte de la familia <strong>${businessName}</strong>.</p>
      <p>Esperamos seguir contando con tu confianza por muchos años más.</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
  {
    key: "navidad",
    label: "Navidad",
    dateForYear: (year) => new Date(year, 11, 24),
    subject: () => "¡Feliz Navidad! 🎄",
    bodyHtml: ({ customerName, businessName, whatsappUrl }) => `
      <p>Hola ${customerName},</p>
      <p>En esta Nochebuena, todo el equipo de <strong>${businessName}</strong> te desea una Feliz Navidad junto a tus seres queridos.</p>
      <p>Gracias por un año más de confianza — ¡nos vemos el próximo!</p>
      ${whatsappButton(whatsappUrl, "Escribir por WhatsApp")}
    `,
  },
];

export function findCampaign(key: string): SpecialDateCampaign | undefined {
  return SPECIAL_DATE_CAMPAIGNS.find((c) => c.key === key);
}
