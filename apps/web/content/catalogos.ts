import type {
  ActivityStatus,
  ActivityType,
  BillingStatus,
  DealChannel,
  DealPriority,
  DealType,
  DealStatus,
  DocumentCode,
  DocumentType,
  LossReason,
  PaymentMethod,
  QuoteStatus,
  StageRequirement,
  UserRole,
} from "@wave/shared";

// Etiquetas de los códigos de @wave/shared. `satisfies` obliga a cubrir cada código:
// si el schema suma un estado, TypeScript marca aquí la etiqueta que falta.
// Cada etiqueta llega con la pantalla que la muestra.

export const ROL_USUARIO = {
  ADMIN: "Administrador",
  VENDEDOR: "Vendedor",
} as const satisfies Record<UserRole, string>;

export const ESTADO_NEGOCIO = {
  OPEN: "Abierto",
  WON: "Ganado",
  LOST: "Perdido",
  REJECTED: "Rechazado",
} as const satisfies Record<DealStatus, string>;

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

// Motivos de perdido y de rechazado (LOSS_REASONS y REJECTION_REASONS de @wave/shared).
export const MOTIVO_CIERRE = {
  NEGOTIATION: "Problemas de negociación",
  COMPETITOR: "Competencia",
  NO_BUDGET: "Falta de presupuesto",
  NO_RESPONSE: "Falta de respuesta",
  BAD_TIMING: "Falta de tiempo",
  OTHER: "Otro",
  NEED_POSTPONED: "Necesidad aplazada",
  PRIORITY_CHANGE: "Cambio de prioridades",
  CLIENT_DECLINED: "Cliente rechaza definitivamente",
  PRODUCT_MISMATCH: "Producto no adecuado",
  REQUIREMENTS_UNMET: "Cliente no cumple requisitos",
  COMMERCIAL_RISK: "Riesgo comercial",
  OUT_OF_SCOPE: "Solicitud fuera del alcance",
  DO_NOT_CONTACT: "Cliente solicita no ser contactado",
  NO_PAYMENT: "No realizó el pago",
} as const satisfies Record<LossReason, string>;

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

// Wave Billing (CRM-31): estado de la entrega de una factura y forma de pago del SRI.
export const ESTADO_FACTURA = {
  PENDING: "Enviando",
  FAILED: "Con error",
  SENT: "En el SRI",
  AUTHORIZED: "Autorizada",
  RETURNED: "Devuelta",
  NOT_AUTHORIZED: "No autorizada",
} as const satisfies Record<BillingStatus, string>;

// Tipo de identificación del comprador en Billing (tabla 6 del SRI).
export const TIPO_IDENTIFICACION = { "04": "RUC", "05": "Cédula", "06": "Pasaporte" } as const satisfies Record<DocumentCode, string>;

export const FORMA_PAGO = {
  "20": "Transferencia",
  "01": "Efectivo",
  "16": "Tarjeta de débito",
  "19": "Tarjeta de crédito",
} as const satisfies Record<PaymentMethod, string>;
