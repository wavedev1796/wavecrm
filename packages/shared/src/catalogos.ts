// Códigos de los enums de Prisma (packages/database/prisma/schema.prisma) para web y API.
// Solo códigos: las etiquetas en español viven en apps/web/content/catalogos.ts.
// apps/web/content/catalogos.test.ts falla si este archivo y el schema se separan.
// DocumentType y DOCUMENT_TYPES ya viven en ecuador.ts.

export const USER_ROLES = ['ADMIN', 'VENDEDOR'] as const;
export type UserRole = (typeof USER_ROLES)[number];

// LOST sigue en el tablero (recuperable); REJECTED va a la papelera.
export const DEAL_STATUSES = ['OPEN', 'WON', 'LOST', 'REJECTED'] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export const ACTIVITY_TYPES = ['CALL', 'EMAIL', 'MEETING', 'TASK', 'WHATSAPP'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const DEAL_CHANNELS = ['WHATSAPP', 'PHONE', 'EMAIL', 'WEB', 'SOCIAL', 'REFERRAL', 'IN_PERSON', 'OTHER'] as const;
export type DealChannel = (typeof DEAL_CHANNELS)[number];
export const DEAL_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type DealPriority = (typeof DEAL_PRIORITIES)[number];
export const DEAL_TYPES = ['NEW_BUSINESS', 'EXISTING_CLIENT'] as const;
export type DealType = (typeof DEAL_TYPES)[number];

export const ACTIVITY_STATUSES = ['PENDING', 'COMPLETED', 'CANCELLED'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

export const QUOTE_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

// Visto bueno del ADMIN para ganar, sobre la cotización aceptada (enum WinApprovalStatus del schema).
export const WIN_APPROVAL_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export type WinApprovalStatus = (typeof WIN_APPROVAL_STATUSES)[number];

// Motivo de un cierre (enum LossReason), perdido o rechazado. Cada cierre elige de su lista; OTHER vale para los dos.
export const CLOSE_REASONS = [
  'NEGOTIATION',
  'COMPETITOR',
  'NO_BUDGET',
  'NO_RESPONSE',
  'BAD_TIMING',
  'OTHER',
  'NEED_POSTPONED',
  'PRIORITY_CHANGE',
  'CLIENT_DECLINED',
  'PRODUCT_MISMATCH',
  'REQUIREMENTS_UNMET',
  'COMMERCIAL_RISK',
  'OUT_OF_SCOPE',
  'DO_NOT_CONTACT',
  'NO_PAYMENT',
] as const;
export type LossReason = (typeof CLOSE_REASONS)[number];

// Perdido: la venta no se concretó por algo que puede cambiar. Los cinco primeros son los más probables
// (P9, 2026-11-13): la web los muestra arriba y el resto en el grupo «Otros motivos».
export const LOSS_REASONS = [
  'NO_PAYMENT',
  'NO_BUDGET',
  'NO_RESPONSE',
  'COMPETITOR',
  'OTHER',
  'BAD_TIMING',
  'NEED_POSTPONED',
  'NEGOTIATION',
  'PRIORITY_CHANGE',
] as const satisfies readonly LossReason[];
export const FREQUENT_LOSS_REASONS = 5;

// Rechazado: decisión explícita de no continuar, del cliente o de la empresa.
export const REJECTION_REASONS = [
  'CLIENT_DECLINED',
  'PRODUCT_MISMATCH',
  'REQUIREMENTS_UNMET',
  'COMMERCIAL_RISK',
  'OUT_OF_SCOPE',
  'DO_NOT_CONTACT',
  'OTHER',
] as const satisfies readonly LossReason[];

// Requisitos para entrar a una etapa (Stage.requirements). Cada etapa elige los suyos; se suman los de las anteriores.
export const STAGE_REQUIREMENTS = [
  'CONTACT',
  'OWNER',
  'INTERACTION',
  'NEED',
  'NEXT_ACTIVITY',
  'SOLUTION',
  'BUDGET',
  'EXPECTED_CLOSE',
  'PROPOSAL_SENT',
] as const;
export type StageRequirement = (typeof STAGE_REQUIREMENTS)[number];

// Pendientes de un cambio de etapa: los requisitos de etapa, las condiciones fijas de cierre y los datos que pide el cambio.
// VIABILITY y PAYMENT_CONFIRMED son condiciones fijas de ganar, no requisitos que se elijan por etapa: no van en la base.
// La comprobación del pago va después de la fecha de cierre: es la última pregunta antes de ganar.
export const TRANSITION_CHECKS = [
  ...STAGE_REQUIREMENTS,
  'VIABILITY',
  'ACCEPTANCE',
  'FINAL_AMOUNT',
  'CLOSED_AT',
  'PAYMENT_CONFIRMED',
  'LOSS_REASON',
  'REJECTION_REASON',
  'REASON',
] as const;
export type TransitionCheck = (typeof TRANSITION_CHECKS)[number];

// IVA de un producto: entero de 0 a 100 (CHECK "DealItem_taxRate_range"). Solo sugerencias; la primera es la por defecto.
export const IVA_SUGGESTIONS = [15, 8, 5, 0] as const;

// Wave Billing (CRM-31): código de IVA que pide la factura, por tarifa. Una tarifa fuera de la tabla no se factura.
export const TAX_CODES: Record<number, string> = { 15: "4", 8: "8", 5: "5", 0: "0" };

// Tipo de identificación del comprador que pide la factura, por tipo de documento del contacto. La empresa siempre es RUC.
export const DOCUMENT_CODES = { CEDULA: "05", RUC: "04", PASAPORTE: "06" } as const;
export type DocumentCode = (typeof DOCUMENT_CODES)[keyof typeof DOCUMENT_CODES];

// Mensaje fijo de una entrega que no obtuvo respuesta de Billing: la factura pudo haberse emitido.
export const BILLING_UNREACHABLE = "No se pudo contactar a Wave Billing.";

// Formas de pago de la factura; la primera es la por defecto.
export const PAYMENT_METHODS = ["20", "01", "16", "19"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// A quién se factura: la empresa del negocio o su contacto.
export const BUYER_PARTIES = ["COMPANY", "CONTACT"] as const;
export type BuyerParty = (typeof BUYER_PARTIES)[number];

// Estado de la entrega a Wave Billing (enum BillingStatus del schema).
export const BILLING_STATUSES = ["PENDING", "FAILED", "SENT", "AUTHORIZED", "RETURNED", "NOT_AUTHORIZED"] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];
