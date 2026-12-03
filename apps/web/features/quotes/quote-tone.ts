import type { QuoteStatus, WinApprovalStatus } from "@wave/shared";

/** Color del estado de una cotización: el mismo en la ficha del negocio y en el listado. */
export const quoteTone = (status: QuoteStatus) =>
  status === "ACCEPTED" ? "success" : status === "REJECTED" ? "danger" : status === "SUPERSEDED" ? "neutral" : "blue";

/** Color de la aprobación de cierre: el mismo en el tablero, la ficha y el listado. */
export const APPROVAL_TONE = {
  PENDING_APPROVAL: "warning",
  APPROVED: "success",
  REJECTED: "danger",
} as const satisfies Record<WinApprovalStatus, string>;
