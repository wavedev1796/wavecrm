import type { BillingStatus, DealStatus, LossReason } from './catalogos';

// Etiquetas que comparten la web y el API: el CSV de reportes (CRM-34) las escribe igual que la pantalla.
// El resto de etiquetas sigue en apps/web/content/catalogos.ts, que también reexporta estas.

export const ESTADO_NEGOCIO = {
  OPEN: 'Abierto',
  WON: 'Ganado',
  LOST: 'Perdido',
  REJECTED: 'Rechazado',
} as const satisfies Record<DealStatus, string>;

// Motivos de perdido y de rechazado (LOSS_REASONS y REJECTION_REASONS).
export const MOTIVO_CIERRE = {
  NEGOTIATION: 'Problemas de negociación',
  COMPETITOR: 'Competencia',
  NO_BUDGET: 'Falta de presupuesto',
  NO_RESPONSE: 'Falta de respuesta',
  BAD_TIMING: 'Falta de tiempo',
  OTHER: 'Otro',
  NEED_POSTPONED: 'Necesidad aplazada',
  PRIORITY_CHANGE: 'Cambio de prioridades',
  CLIENT_DECLINED: 'Cliente rechaza definitivamente',
  PRODUCT_MISMATCH: 'Producto no adecuado',
  REQUIREMENTS_UNMET: 'Cliente no cumple requisitos',
  COMMERCIAL_RISK: 'Riesgo comercial',
  OUT_OF_SCOPE: 'Solicitud fuera del alcance',
  DO_NOT_CONTACT: 'Cliente solicita no ser contactado',
  NO_PAYMENT: 'No realizó el pago',
} as const satisfies Record<LossReason, string>;

// Wave Billing (CRM-31): estado de la entrega de una factura.
export const ESTADO_FACTURA = {
  PENDING: 'Enviando',
  FAILED: 'Con error',
  SENT: 'En el SRI',
  AUTHORIZED: 'Autorizada',
  RETURNED: 'Devuelta',
  NOT_AUTHORIZED: 'No autorizada',
} as const satisfies Record<BillingStatus, string>;
