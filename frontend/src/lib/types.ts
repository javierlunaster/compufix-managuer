// Tipos livianos que reflejan las formas de respuesta del backend (Fases
// 1-9). No son un espejo exacto del schema.prisma completo — solo los
// campos que la interfaz realmente consume en esta fase.

export type Role = { id: number; name: string };

// Respuesta paginada estándar (ver RepairOrdersService/CustomersService en
// el backend) — `data` trae solo la página actual, `total` es el conteo
// completo de la búsqueda (con los mismos filtros), para poder calcular
// cuántas páginas hay.
export type Paginated<T> = {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
};

/**
 * Usuario del sistema tal como lo devuelve la gestión de usuarios
 * (Administrador) — distinto de `AuthUser`, que es la sesión actual.
 */
export type SystemUser = {
  id: number;
  fullName: string;
  documentId?: string | null;
  email?: string | null;
  phone?: string | null;
  username: string;
  roleId: number;
  role: { id: number; name: string };
  specialty?: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  signatureUrl?: string | null;
};

export type AuthUser = {
  id: number;
  fullName: string;
  username: string;
  role: string;
  mustChangePassword: boolean;
};

export type Customer = {
  id: number;
  fullName: string;
  customerType: "PERSON" | "COMPANY";
  documentId?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  notes?: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  devices?: Device[];
};

export type Device = {
  id: number;
  customerId: number;
  deviceTypeId: number;
  deviceType?: { id: number; name: string };
  brandId?: number | null;
  brand?: { id: number; name: string } | null;
  model?: string | null;
  serialNumber?: string | null;
  boardModel?: string | null;
  cpu?: string | null;
  ram?: string | null;
  disk?: string | null;
  operatingSystem?: string | null;
  notes?: string | null;
  contactName?: string | null;
  status?: "ACTIVE" | "INACTIVE";
  customer?: { id: number; fullName: string; phone?: string | null };
  repairOrders?: { id: number; orderCode: string; status: RepairStatus; entryDate: string }[];
};

export type Brand = { id: number; name: string; status?: "ACTIVE" | "INACTIVE" };
export type DeviceTypeCatalog = { id: number; name: string; status?: "ACTIVE" | "INACTIVE" };

export const REPAIR_STATUSES = [
  "RECEIVED",
  "DIAGNOSING",
  "QUOTING",
  "AWAITING_APPROVAL",
  "APPROVED",
  "IN_REPAIR",
  "AWAITING_PART",
  "TESTING",
  "REPAIRED",
  "READY_FOR_PICKUP",
  "DELIVERED",
  "NOT_REPAIRED",
  "CANCELLED",
  "WARRANTY",
] as const;

export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export const REPAIR_STATUS_LABELS: Record<RepairStatus, string> = {
  RECEIVED: "Ingresado",
  DIAGNOSING: "En diagnóstico",
  QUOTING: "Cotizando",
  AWAITING_APPROVAL: "Esperando aprobación",
  APPROVED: "Aprobado",
  IN_REPAIR: "En reparación",
  AWAITING_PART: "Esperando repuesto",
  TESTING: "En pruebas",
  REPAIRED: "Reparado",
  READY_FOR_PICKUP: "Listo para entrega",
  DELIVERED: "Entregado",
  NOT_REPAIRED: "No reparado",
  CANCELLED: "Cancelado",
  WARRANTY: "En garantía",
};

export const FAULT_CATEGORIES = [
  "NO_ENCIENDE",
  "PANTALLA",
  "BATERIA",
  "TECLADO",
  "CARGADOR_PUERTO_CARGA",
  "DISCO_ALMACENAMIENTO",
  "SOFTWARE_SISTEMA_OPERATIVO",
  "VIRUS_MALWARE",
  "RED_WIFI",
  "SOBRECALENTAMIENTO_VENTILADOR",
  "AUDIO_SONIDO",
  "CAMARA",
  "MANTENIMIENTO_PREVENTIVO",
  "OTRO",
] as const;

export type FaultCategory = (typeof FAULT_CATEGORIES)[number];

export const FAULT_CATEGORY_LABELS: Record<FaultCategory, string> = {
  NO_ENCIENDE: "No enciende",
  PANTALLA: "Pantalla",
  BATERIA: "Batería",
  TECLADO: "Teclado",
  CARGADOR_PUERTO_CARGA: "Cargador / puerto de carga",
  DISCO_ALMACENAMIENTO: "Disco / almacenamiento",
  SOFTWARE_SISTEMA_OPERATIVO: "Software / sistema operativo",
  VIRUS_MALWARE: "Virus / malware",
  RED_WIFI: "Red / WiFi",
  SOBRECALENTAMIENTO_VENTILADOR: "Sobrecalentamiento / ventilador",
  AUDIO_SONIDO: "Audio / sonido",
  CAMARA: "Cámara",
  MANTENIMIENTO_PREVENTIVO: "Mantenimiento preventivo",
  OTRO: "Otro",
};

export type RepairOrderListItem = {
  id: number;
  orderCode: string;
  status: RepairStatus;
  entryDate: string;
  totalValue: string;
  paidAmount: string;
  customer: { id: number; fullName: string; phone?: string | null };
  device: { id: number; model?: string | null; serialNumber?: string | null };
  technician?: { id: number; fullName: string } | null;
  // Cuándo pasó a "Listo para entrega" por última vez — null si nunca ha
  // estado en ese estado. Ver RepairOrdersService.findAll (mapListItem).
  readyForPickupSince?: string | null;
  estimatedDeliveryDate?: string | null;
};

export type StatusHistoryEntry = {
  id: number;
  previousStatus: RepairStatus | null;
  newStatus: RepairStatus;
  changedAt: string;
  notes?: string | null;
  user: { id: number; fullName: string };
};

export type DiagnosticMeasurement = {
  id: number;
  pointName: string;
  expectedValue?: string | null;
  measuredValue?: string | null;
  unit?: string | null;
  status?: string | null;
};

export type Diagnostic = {
  id: number;
  boardReference?: string | null;
  chargerIc?: string | null;
  initialSymptom?: string | null;
  componentSuspected?: string | null;
  componentReplaced?: string | null;
  biosReprogrammed: boolean;
  ecReviewed: boolean;
  ecReprogrammed: boolean;
  proceduresPerformed?: string | null;
  result?: string | null;
  createdAt: string;
  technician?: { id: number; fullName: string } | null;
  measurements: DiagnosticMeasurement[];
  photos: Attachment[];
};

export type Attachment = {
  id: number;
  fileUrl: string;
  fileType: string;
  category?: string | null;
  description?: string | null;
  uploadedAt: string;
  uploadedBy: { id: number; fullName: string };
};

// Inventario de placas base de SCRAP (ver scrap-boards/ en el backend) —
// placas donadas/desechadas que se conservan solo como fuente de
// componentes para reparar OTRAS placas.
export type ScrapComponentStatus = "AVAILABLE" | "REMOVED";

export const SCRAP_COMPONENT_STATUS_LABELS: Record<ScrapComponentStatus, string> = {
  AVAILABLE: "Disponible",
  REMOVED: "Usado",
};

export type ScrapComponent = {
  id: number;
  scrapBoardId: number;
  designator: string;
  reference: string;
  description?: string | null;
  quantity: number;
  status: ScrapComponentStatus;
  removedAt?: string | null;
  createdAt: string;
};

export type ScrapBoardFile = {
  id: number;
  fileUrl: string;
  fileType: string;
  category: string;
  description?: string | null;
  uploadedAt: string;
  uploadedBy: { id: number; fullName: string };
};

export type ScrapBoardListItem = {
  id: number;
  code: string;
  model: string;
  location?: string | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  brand?: { id: number; name: string } | null;
  deviceType?: { id: number; name: string } | null;
  _count: { components: number };
};

export type ScrapBoardDetail = Omit<ScrapBoardListItem, "_count"> & {
  notes?: string | null;
  components: ScrapComponent[];
  files: ScrapBoardFile[];
};

export type ImportComponentsResult = {
  imported: number;
  errors: { row: number; message: string }[];
};

export type ScrapComponentSearchResult = ScrapComponent & {
  scrapBoard: {
    id: number;
    code: string;
    model: string;
    location?: string | null;
    status: "ACTIVE" | "INACTIVE";
    brand?: { id: number; name: string } | null;
    deviceType?: { id: number; name: string } | null;
  };
};

export type RepairLogEntry = {
  id: number;
  date: string;
  procedure?: string | null;
  measurement?: string | null;
  component?: string | null;
  reference?: string | null;
  result?: string | null;
  notes?: string | null;
  technician: { id: number; fullName: string };
  photos: Attachment[];
};

export type RepairProcedureEntry = {
  id: number;
  description: string;
  performedAt: string;
};

export type RepairPartEntry = {
  id: number;
  productId: number | null;
  description?: string | null;
  quantity: number;
  unitCost: string;
  unitPrice: string;
  product: { id: number; sku: string; description: string } | null;
};

export type RepairServiceEntry = {
  id: number;
  serviceId?: number | null;
  description?: string | null;
  price: string;
  cost: string;
  service?: { id: number; code?: string | null; name: string } | null;
};

export type PaymentEntry = {
  id: number;
  amount: string;
  method: string;
  date: string;
  reference?: string | null;
  user: { id: number; fullName: string };
};

export type QuotationSummary = {
  id: number;
  quotationNumber: string;
  status: string;
  total: string;
};

export type WarrantyStatus = "ACTIVE" | "EXPIRED" | "CLAIMED";

export const WARRANTY_STATUS_LABELS: Record<WarrantyStatus, string> = {
  ACTIVE: "Vigente",
  EXPIRED: "Vencida",
  CLAIMED: "Reclamada",
};

export type EmailNotificationEvent =
  | "ORDER_RECEIVED"
  | "ORDER_READY"
  | "QUOTATION_SENT"
  | "FOLLOWUP_TEST_CHECK"
  | "FOLLOWUP_MAINTENANCE_6M"
  | "FOLLOWUP_MAINTENANCE_12M"
  | "FOLLOWUP_PICKUP_REMINDER"
  | "FOLLOWUP_BALANCE_REMINDER";
export type EmailNotificationStatus = "SENT" | "FAILED";

export const EMAIL_NOTIFICATION_EVENT_LABELS: Record<EmailNotificationEvent, string> = {
  ORDER_RECEIVED: "Equipo recibido",
  ORDER_READY: "Equipo listo para entrega",
  QUOTATION_SENT: "Cotización enviada",
  FOLLOWUP_TEST_CHECK: "Seguimiento post-entrega (3 días)",
  FOLLOWUP_MAINTENANCE_6M: "Oferta de mantenimiento (6 meses)",
  FOLLOWUP_MAINTENANCE_12M: "Oferta de mantenimiento (12 meses)",
  FOLLOWUP_PICKUP_REMINDER: "Recordatorio de entrega pendiente",
  FOLLOWUP_BALANCE_REMINDER: "Recordatorio de saldo pendiente",
};

export type EmailNotification = {
  id: number;
  event: EmailNotificationEvent;
  recipient: string;
  subject: string;
  status: EmailNotificationStatus;
  errorMessage?: string | null;
  sentAt: string;
};

export type Warranty = {
  id: number;
  deliveryDate: string;
  warrantyStartDate: string;
  warrantyEndDate: string;
  coverageDescription: string;
  status: WarrantyStatus;
  claimNotes?: string | null;
  repairOrder?: {
    id: number;
    orderCode: string;
    customerId?: number;
    deviceId?: number;
    customer?: { id: number; fullName: string; phone?: string | null };
  };
  claimingCustomer?: { id: number; fullName: string } | null;
};

export type RepairOrderDetail = {
  id: number;
  orderCode: string;
  status: RepairStatus;
  entryDate: string;
  deliveryDate?: string | null;
  estimatedDeliveryDate?: string | null;
  reportedIssue: string;
  faultCategory?: FaultCategory | null;
  entryReason?: string | null;
  physicalCondition?: string | null;
  accessoriesNotes?: string | null;
  chargerReceived: boolean;
  batteryReceived: boolean;
  keyboardReceived: boolean;
  mouseReceived: boolean;
  notes?: string | null;
  totalValue: string;
  paidAmount: string;
  balance: string;
  customer: Customer;
  technician?: { id: number; fullName: string; specialty?: string | null } | null;
  device: Device;
  statusHistory: StatusHistoryEntry[];
  procedures: RepairProcedureEntry[];
  diagnostics: Diagnostic[];
  logs: RepairLogEntry[];
  partsUsed: RepairPartEntry[];
  servicesUsed: RepairServiceEntry[];
  quotations: QuotationSummary[];
  payments: PaymentEntry[];
  photos: Attachment[];
  warranties: Warranty[];
  emailNotifications: EmailNotification[];
  hardwareTestResults: HardwareTestResult[];
  customerSignatureUrl?: string | null;
  customerSignatureDate?: string | null;
};

export type HardwareTestCategory = "KEYBOARD" | "CAMERA" | "SOUND" | "DISK" | "PERIPHERALS";
export type HardwareTestStatus = "PASSED" | "FAILED" | "NOT_APPLICABLE";

export const HARDWARE_TEST_CATEGORY_LABELS: Record<HardwareTestCategory, string> = {
  KEYBOARD: "Teclado",
  CAMERA: "Cámara",
  SOUND: "Sonido",
  DISK: "Disco",
  PERIPHERALS: "Periféricos",
};

export const HARDWARE_TEST_STATUS_LABELS: Record<HardwareTestStatus, string> = {
  PASSED: "Aprobado",
  FAILED: "Falla",
  NOT_APPLICABLE: "No aplica",
};

export type HardwareTestResult = {
  id: number;
  category: HardwareTestCategory;
  testName: string;
  status: HardwareTestStatus;
  notes?: string | null;
  testedAt: string;
  testedBy?: { id: number; fullName: string } | null;
};

export type PartsCostSummary = {
  partsCost: number;
  partsRevenue: number;
  servicesCost: number;
  servicesRevenue: number;
  externalExpenses: number;
  externalExpenseMovements: {
    id: number;
    category: string;
    amount: number;
    description?: string | null;
    date: string;
  }[];
  totalCharged: number;
  profit: number;
  marginPct: number;
};

export type Product = {
  id: number;
  sku: string;
  internalCode?: string | null;
  description: string;
  cost: string;
  salePrice: string;
  stock: number;
  minStock: number;
  location?: string | null;
  warrantyMonths?: number | null;
  status?: "ACTIVE" | "INACTIVE";
  categoryId: number;
  category?: { id: number; name: string };
  brandId?: number | null;
  brand?: { id: number; name: string } | null;
  supplierRefs?: {
    id: number;
    supplierRef: string;
    lastCost?: string | null;
    supplier: { id: number; name: string };
  }[];
  photos?: Attachment[];
};

// --- Rotación de inventario ---------------------------------------------
// "Rotación" = unidades vendidas + usadas en reparaciones + usadas en
// servicios externos en el periodo — ver TurnoverReportService en el
// backend. La clasificación es relativa al propio catálogo (terciles),
// no un umbral fijo.
export type TurnoverClassification = "ALTA" | "MEDIA" | "BAJA" | "SIN_MOVIMIENTO";
export type TurnoverPriority = "REABASTECER" | "REVISAR_SIN_MOVIMIENTO" | null;

export const TURNOVER_CLASSIFICATION_LABELS: Record<TurnoverClassification, string> = {
  ALTA: "Alta rotación",
  MEDIA: "Rotación media",
  BAJA: "Baja rotación",
  SIN_MOVIMIENTO: "Sin movimiento",
};

export type TurnoverRow = {
  productId: number;
  sku: string;
  description: string;
  category: string;
  brand?: string | null;
  stock: number;
  minStock: number;
  inventoryValue: number;
  unitsOut: number;
  avgDailyOut: number;
  daysOfStockRemaining: number | null;
  classification: TurnoverClassification;
  priority: TurnoverPriority;
  suggestedOrderQty: number | null;
};

// Agrupa las filas por categoría o por marca — para decidir en qué línea
// de producto enfocar el presupuesto de compras, no solo producto por
// producto.
export type TurnoverGroupRow = {
  name: string;
  productCount: number;
  unitsOut: number;
  inventoryValue: number;
  altaCount: number;
};

export type TurnoverReport = {
  days: number;
  generatedAt: string;
  summary: {
    alta: number;
    media: number;
    baja: number;
    sinMovimiento: number;
    valorInmovilizado: number;
  };
  top: { description: string; unitsOut: number }[];
  byCategory: TurnoverGroupRow[];
  byBrand: TurnoverGroupRow[];
  products: TurnoverRow[];
};

export type ProductTurnoverTrendPoint = { month: string; unitsOut: number };

export type ProductCategory = { id: number; name: string };

export type InventoryMovement = {
  id: number;
  type: string;
  quantity: number;
  unitCost?: string | null;
  notes?: string | null;
  createdAt: string;
  user: { id: number; fullName: string };
};

export type Service = {
  id: number;
  code?: string | null;
  name: string;
  description?: string | null;
  basePrice: string;
  estimatedCost?: string | null;
  warrantyMonths?: number | null;
  estimatedTimeHours?: string | null;
  status?: "ACTIVE" | "INACTIVE";
};

export const QUOTATION_STATUSES = [
  "DRAFT",
  "SENT",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "CONVERTED",
] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  DRAFT: "Borrador",
  SENT: "Enviada",
  PENDING: "En espera",
  APPROVED: "Aprobada",
  REJECTED: "Rechazada",
  EXPIRED: "Vencida",
  CONVERTED: "Convertida",
};

export type QuotationItemType = "PART" | "SERVICE" | "LABOR" | "OTHER";

export type QuotationItem = {
  id: number;
  type: QuotationItemType;
  description: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
  product?: { id: number; sku: string; description: string } | null;
  service?: {
    id: number;
    code?: string | null;
    name: string;
    description?: string | null;
    warrantyMonths?: number | null;
  } | null;
};

export type QuotationListItem = {
  id: number;
  quotationNumber: string;
  status: QuotationStatus;
  date: string;
  total: string;
  customer: { id: number; fullName: string };
  sourceOrder?: { id: number; orderCode: string } | null;
  group?: { id: number; groupNumber: string } | null;
};

export type QuotationDetail = {
  id: number;
  quotationNumber: string;
  status: QuotationStatus;
  date: string;
  subtotal: string;
  discount: string;
  tax: string;
  shipping: string;
  total: string;
  validUntil?: string | null;
  notes?: string | null;
  respondedAt?: string | null;
  customer: { id: number; fullName: string; phone?: string | null };
  sourceOrder?: { id: number; orderCode: string; status: string } | null;
  group?: { id: number; groupNumber: string } | null;
  items: QuotationItem[];
};

// Cotización unificada (ver QuotationGroupsService en el backend) — agrupa
// varias cotizaciones de un mismo cliente (ej. varios equipos recibidos a
// la vez) bajo un solo total combinado, sin fusionar sus datos: cada
// miembro conserva su propio número/estado/items. El grupo no tiene su
// propio estado en la base de datos — `status` y `total` ya vienen
// calculados por el backend a partir de sus cotizaciones.
export type QuotationGroupMember = {
  id: number;
  quotationNumber: string;
  status: QuotationStatus;
  total: string;
  respondedAt?: string | null;
  sourceOrder?: { id: number; orderCode: string; status?: string } | null;
  items?: QuotationItem[];
};

export type QuotationGroupListItem = {
  id: number;
  groupNumber: string;
  date: string;
  notes?: string | null;
  customer: { id: number; fullName: string; phone?: string | null; email?: string | null };
  quotations: QuotationGroupMember[];
  total: number;
  status: QuotationStatus;
};

export type QuotationGroupDetail = QuotationGroupListItem;

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  NEQUI: "Nequi",
  BANCOLOMBIA: "Bancolombia",
  TRANSFER: "Transferencia",
  CARD: "Tarjeta",
  OTHER: "Otro",
};

export type PaymentMethod = keyof typeof PAYMENT_METHOD_LABELS;

export type Supplier = {
  id: number;
  name: string;
  contactName?: string | null;
  documentId?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  address?: string | null;
  paymentAccount?: string | null;
  notes?: string | null;
  status?: "ACTIVE" | "INACTIVE";
  purchases?: { id: number; date: string; total: string; paymentStatus: string }[];
};

export type SaleItem = {
  id: number;
  productId: number | null;
  description?: string | null;
  quantity: number;
  unitCost?: string | null;
  unitPrice: string;
  discount: string;
  subtotal: string;
  product: { id: number; sku: string; description: string } | null;
};

export type Sale = {
  id: number;
  date: string;
  invoiceNumber?: string | null;
  subtotal: string;
  discount: string;
  total: string;
  paidAmount: string;
  paymentMethod: string;
  status: string;
  customer?: { id: number; fullName: string } | null;
  seller: { id: number; fullName: string };
  items?: SaleItem[];
};

// Lo que devuelve GET /sales/pending — igual a Sale pero con balance ya
// calculado por el backend (total - paidAmount) y el teléfono del
// cliente a la mano (siempre hay cliente: una venta con saldo pendiente
// no puede ser anónima, ver SalesService.create).
export type PendingSale = Sale & {
  balance: string;
  customer: { id: number; fullName: string; phone: string };
};

export type PurchaseItem = {
  id: number;
  quantity: number;
  unitCost: string;
  subtotal: string;
  product: { id: number; sku: string; description: string };
};

export type Purchase = {
  id: number;
  date: string;
  invoiceNumber?: string | null;
  subtotal: string;
  tax: string;
  shipping: string;
  total: string;
  paymentMethod?: string | null;
  paymentStatus: "PENDING" | "PARTIAL" | "PAID";
  status?: "ACTIVE" | "INACTIVE";
  supplier: { id: number; name: string };
  items?: PurchaseItem[];
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendiente",
  PARTIAL: "Parcial",
  PAID: "Pagada",
};

// Servicios externos (ver ServiceJobsService en el backend) — trabajos en
// sitio con un técnico, facturados como "cuenta de cobro", con el pago
// repartido entre el taller y el técnico.
export type ServiceJobItem = {
  id: number;
  brand: string;
  code?: string | null;
  observation: string;
  value: string;
};

export type ServiceJobPartEntry = {
  id: number;
  productId: number;
  quantity: number;
  unitCost: string;
  product: { id: number; sku: string; description: string };
};

export type ServiceJobListItem = {
  id: number;
  accountNumber: number;
  date: string;
  description: string;
  chargedAmount: string;
  retentionAmount: string;
  amountToPayTechnician: string;
  // Dos estados independientes: si el cliente ya pagó la cuenta de cobro
  // (dispara el ingreso de caja) y si ya se le pagó al técnico su comisión
  // (requiere que el cliente haya pagado primero) — ver ServiceJobsService.
  clientPaymentStatus: "PENDING" | "PARTIAL" | "PAID";
  technicianPaymentStatus: "PENDING" | "PARTIAL" | "PAID";
  customer: { id: number; fullName: string };
  technician: { id: number; fullName: string };
  items: { id: number }[];
};

export type ServiceJobDetail = Omit<ServiceJobListItem, "customer" | "technician" | "items"> & {
  notes?: string | null;
  customer: { id: number; fullName: string; phone?: string | null; documentId?: string | null };
  technician: { id: number; fullName: string; documentId?: string | null };
  items: ServiceJobItem[];
  parts: ServiceJobPartEntry[];
};

export type CashMovementEntry = {
  id: number;
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: string;
  description?: string | null;
  date: string;
  user: { id: number; fullName: string };
  repairOrder?: { id: number; orderCode: string } | null;
  paymentMethod?: string | null;
};

export type CashSummary = {
  openingAmount: number;
  byMethod: { method: string; income: number; expense: number; net: number }[];
  cashIncome: number;
  cashExpense: number;
  otherIncome: number;
  otherExpense: number;
  expectedCash: number;
};

export type UnrecordedCollection = {
  kind: "payment" | "sale" | "service-job";
  id: number;
  date: string;
  amount: number;
  paymentMethod: string | null;
  customerName: string;
  category: string;
  label: string;
  repairOrder: { id: number; orderCode: string } | null;
};

export type CashRegister = {
  id: number;
  openedAt: string;
  closedAt?: string | null;
  openingAmount: string;
  closingAmount?: string | null;
  expectedAmount?: string | null;
  difference?: string | null;
  status: "OPEN" | "CLOSED";
  openedBy: { id: number; fullName: string };
  closedBy?: { id: number; fullName: string } | null;
  movements?: CashMovementEntry[];
  summary?: CashSummary;
};

export type DashboardSummary = {
  equiposRecibidosHoy: number;
  equiposPorEstado: Record<string, number>;
  cotizacionesPendientes: number;
  dineroPendienteClientes: number;
  ventasDelDia: number;
  ingresosDelMes: number;
  gastosDelMes: number;
  flujoCajaDelMes: number;
  repuestosStockBajo: number;
  garantiasPorVencer: number;
  reparacionesPorTecnico: { technician: string; count: number }[];
};

export type MonthlyCount = { month: string; count: number };
export type MonthlyRevenue = { month: string; total: number };
export type BrandCount = { brand: string; count: number };
export type IssueCount = { issue: string; count: number };

// --- Portal de clientes ------------------------------------------------
// Formas de datos deliberadamente reducidas: nada de contraseñas de
// equipo, notas internas, bitácora técnica, diagnósticos ni cotizaciones
// — ver customer-portal.service.ts en el backend para el detalle exacto
// de qué se excluye y por qué.

export type PortalOrderSummary = {
  id: number;
  orderCode: string;
  status: RepairStatus;
  entryDate: string;
  deliveryDate?: string | null;
  totalValue: string;
  paidAmount: string;
  device: {
    model?: string | null;
    brand?: { name: string } | null;
    deviceType?: { name: string } | null;
  };
  // Solo cotizaciones SENT/PENDING de esta orden — ver customer-portal.service.ts.
  quotations: { id: number }[];
};

export type PortalQuotationSummary = {
  id: number;
  quotationNumber: string;
  date: string;
  status: QuotationStatus;
  total: string;
  validUntil?: string | null;
  sourceOrder?: { id: number; orderCode: string } | null;
};

export type PortalQuotationItem = {
  id: number;
  description: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
  service?: { description?: string | null; warrantyMonths?: number | null } | null;
};

export type PortalQuotationDetail = PortalQuotationSummary & {
  subtotal: string;
  discount: string;
  tax: string;
  shipping: string;
  items: PortalQuotationItem[];
};

// Cotización unificada vista desde el portal del cliente — equivalente a
// QuotationGroupListItem/Detail pero con los campos que sí expone
// customer-portal.service.ts (nunca más de lo que el cliente debe ver).
export type PortalQuotationGroupSummary = {
  id: number;
  groupNumber: string;
  date: string;
  total: number;
  status: QuotationStatus;
  quotations: { id: number; status: QuotationStatus; total: string }[];
};

export type PortalQuotationGroupDetail = Omit<PortalQuotationGroupSummary, "quotations"> & {
  notes?: string | null;
  quotations: {
    id: number;
    quotationNumber: string;
    status: QuotationStatus;
    total: string;
    sourceOrder?: { id: number; orderCode: string } | null;
    items: PortalQuotationItem[];
  }[];
};

export type PortalOrderDetail = Omit<PortalOrderSummary, "quotations"> & {
  reportedIssue: string;
  physicalCondition?: string | null;
  chargerReceived: boolean;
  batteryReceived: boolean;
  keyboardReceived: boolean;
  mouseReceived: boolean;
  device: PortalOrderSummary["device"] & { serialNumber?: string | null };
  photos: { id: number; fileUrl: string; uploadedAt: string; category?: string | null }[];
  customerSignatureUrl?: string | null;
  customerSignatureDate?: string | null;
  // Resumen completo (no solo pendientes, a diferencia de PortalOrderSummary)
  // de las cotizaciones nacidas de esta orden.
  quotations: Omit<PortalQuotationSummary, "sourceOrder">[];
  diagnostics: {
    id: number;
    createdAt: string;
    initialSymptom?: string | null;
    componentSuspected?: string | null;
    componentReplaced?: string | null;
    result?: string | null;
    technician?: { fullName: string } | null;
    measurements: {
      id: number;
      pointName: string;
      expectedValue?: string | null;
      measuredValue?: string | null;
      unit?: string | null;
      status?: string | null;
    }[];
    photos: { id: number; fileUrl: string; uploadedAt: string }[];
  }[];
  logs: {
    id: number;
    date: string;
    procedure?: string | null;
    measurement?: string | null;
    component?: string | null;
    reference?: string | null;
    result?: string | null;
    notes?: string | null;
    technician?: { fullName: string } | null;
    photos: { id: number; fileUrl: string; uploadedAt: string }[];
  }[];
  payments: { id: number; date: string; amount: string; method: string }[];
  warranties: {
    id: number;
    coverageDescription: string;
    warrantyEndDate: string;
    status: WarrantyStatus;
  }[];
  hardwareTestResults: {
    id: number;
    category: HardwareTestCategory;
    testName: string;
    status: HardwareTestStatus;
    notes?: string | null;
    testedAt: string;
  }[];
};

// Marca y personalización del negocio (ver BusinessSettingsController en
// el backend) — fila única editable desde la página "Configuración"
// (solo Administrador), reemplazando las variables VITE_* horneadas al
// build por valores que cualquier cliente puede cambiar sin un redespliegue.
export type BusinessSettings = {
  id: number;
  businessName: string;
  shortName: string;
  tagline: string;
  locationTag: string;
  footerLocation: string;
  footerTagline: string;
  phoneDisplay?: string | null;
  phoneDial?: string | null;
  whatsappNumber?: string | null;
  whatsappMessage: string;
  addressLine1?: string | null;
  addressLine2?: string | null;
  addressCity?: string | null;
  mapsUrlOverride?: string | null;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  youtubeUrl?: string | null;
  logoUrl?: string | null;
  notificationEmail?: string | null;
  accentColor: string;
  accentStrongColor: string;
  // Servicios externos (ver ServiceJobsService/DocumentsService en el
  // backend): numeración de la próxima cuenta de cobro, y la identidad
  // del propietario que SIEMPRE firma ese documento (nunca el técnico que
  // hizo el trabajo — su nombre de usuario suele ser el genérico
  // "Administrador", no sirve para un documento formal).
  nextServiceJobAccountNumber: number;
  ownerFullName?: string | null;
  ownerDocumentId?: string | null;
  ownerSignatureUrl?: string | null;
  updatedAt: string;
};

// Vitrina pública (ver PublicCatalogController en el backend) — nunca
// trae costo ni cantidad exacta de stock, solo lo seguro para mostrar sin
// login a cualquiera con el link.
export type PublicProduct = {
  id: number;
  sku: string;
  description: string;
  salePrice: string;
  inStock: boolean;
  warrantyMonths?: number | null;
  category: { id: number; name: string };
  brand?: { id: number; name: string } | null;
  photos: { id: number; fileUrl: string }[];
};

export type PublicCatalogFilters = {
  categories: { id: number; name: string }[];
  brands: { id: number; name: string }[];
};

// Ver SpecialDateCampaignsService — saludos prefabricados por correo para
// fechas importantes en Colombia (Navidad, Reyes Magos, Amor y Amistad...).
export type SpecialDateCampaignSummary = {
  key: string;
  label: string;
  date: string;
  isPast: boolean;
  sentThisYear: boolean;
  sentAt: string | null;
  sentCount: number | null;
  failedCount: number | null;
};

export type SpecialDateCampaignList = {
  campaigns: SpecialDateCampaignSummary[];
  customersWithEmail: number;
};
