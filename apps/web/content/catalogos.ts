import type {
  ActivityStatus,
  ActivityType,
  DealChannel,
  DealPriority,
  DealType,
  DocumentCode,
  DocumentType,
  PaymentMethod,
  QuoteStatus,
  StageRequirement,
  UserRole,
  WinApprovalStatus,
} from "@wave/shared";

// Etiquetas de los códigos de @wave/shared. `satisfies` obliga a cubrir cada código:
// si el schema suma un estado, TypeScript marca aquí la etiqueta que falta.
// Cada etiqueta llega con la pantalla que la muestra.
// Estado del negocio, motivo de cierre y estado de factura viven en @wave/shared porque el CSV del API (CRM-34) también los usa.
export { ESTADO_FACTURA, ESTADO_NEGOCIO, MOTIVO_CIERRE } from "@wave/shared";

export const ROL_USUARIO = {
  ADMIN: "Administrador",
  VENDEDOR: "Vendedor",
} as const satisfies Record<UserRole, string>;

export const TIPO_ACTIVIDAD = {
  CALL: "Llamada",
  EMAIL: "Correo",
  MEETING: "Reunión",
  TASK: "Tarea",
  WHATSAPP: "WhatsApp",
} as const satisfies Record<ActivityType, string>;

export const CANAL_CONTACTO = {
  WHATSAPP: "WhatsApp",
  PHONE: "Teléfono",
  EMAIL: "Correo",
  WEB: "Web",
  SOCIAL: "Redes sociales",
  REFERRAL: "Referido",
  IN_PERSON: "Presencial",
  OTHER: "Otro",
} as const satisfies Record<DealChannel, string>;

export const PRIORIDAD_NEGOCIO = {
  LOW: "Baja",
  MEDIUM: "Media",
  HIGH: "Alta",
} as const satisfies Record<DealPriority, string>;

export const TIPO_NEGOCIO = {
  NEW_BUSINESS: "Nuevo negocio",
  EXISTING_CLIENT: "Cliente existente",
} as const satisfies Record<DealType, string>;

export const TIPO_DOCUMENTO = {
  CEDULA: { etiqueta: "Cédula", ejemplo: "1712345675" },
  RUC: { etiqueta: "RUC", ejemplo: "1712345675001" },
  PASAPORTE: { etiqueta: "Pasaporte", ejemplo: "AB123456" },
} as const satisfies Record<DocumentType, { etiqueta: string; ejemplo: string }>;

export const ESTADO_ACTIVIDAD = {
  PENDING: "Pendiente",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
} as const satisfies Record<ActivityStatus, string>;

export const ESTADO_COTIZACION = {
  DRAFT: "Borrador",
  SENT: "Enviada",
  ACCEPTED: "Aceptada",
  REJECTED: "Rechazada",
  EXPIRED: "Vencida",
  SUPERSEDED: "Desactualizada",
} as const satisfies Record<QuoteStatus, string>;

/** CRM-105: visto bueno del ADMIN sobre la cotización aceptada, antes de cerrar como ganado. */
export const APROBACION_CIERRE = {
  PENDING_APPROVAL: "Pendiente de aprobación",
  APPROVED: "Cierre aprobado",
  REJECTED: "Cierre observado",
} as const satisfies Record<WinApprovalStatus, string>;

export const REQUISITO_ETAPA = {
  CONTACT: "Contacto identificable",
  OWNER: "Responsable asignado",
  INTERACTION: "Primera interacción realizada",
  NEED: "Necesidad documentada",
  NEXT_ACTIVITY: "Próxima actividad con fecha",
  SOLUTION: "Solución de interés",
  BUDGET: "Presupuesto evaluado o justificado",
  EXPECTED_CLOSE: "Fecha estimada de cierre",
  PROPOSAL_SENT: "Propuesta enviada",
} as const satisfies Record<StageRequirement, string>;

// Wave Billing (CRM-31): forma de pago del SRI.
// Tipo de identificación del comprador en Billing (tabla 6 del SRI).
export const TIPO_IDENTIFICACION = { "04": "RUC", "05": "Cédula", "06": "Pasaporte" } as const satisfies Record<DocumentCode, string>;

export const FORMA_PAGO = {
  "20": "Transferencia",
  "01": "Efectivo",
  "16": "Tarjeta de débito",
  "19": "Tarjeta de crédito",
} as const satisfies Record<PaymentMethod, string>;
