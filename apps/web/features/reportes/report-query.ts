import { DEAL_STATUSES, type DealStatus } from "@wave/shared";

export const REPORT_TYPES = ["negocios", "cierres", "vendedores"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export type Vista = ReportType | "resumen";
const VISTAS: readonly string[] = [...REPORT_TYPES, "resumen"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export const isReportType = (value: string): value is ReportType =>
  (REPORT_TYPES as readonly string[]).includes(value);

/**
 * Filtros de /reportes. Pantalla, CSV y PDF parten de aquí para pedir al API exactamente lo mismo.
 * El periodo por defecto es el mes en curso en hora de Ecuador; el estado no aplica a vendedores.
 */
export function reportParams(raw: Params) {
  const today = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const vista = (VISTAS.includes(one(raw.vista)) ? one(raw.vista) : "negocios") as Vista;
  const from = DAY.test(one(raw.from)) ? one(raw.from) : `${today.slice(0, 8)}01`;
  const to = DAY.test(one(raw.to)) ? one(raw.to) : today;
  const ownerId = one(raw.ownerId);
  const status =
    vista !== "vendedores" && (DEAL_STATUSES as readonly string[]).includes(one(raw.status))
      ? (one(raw.status) as DealStatus)
      : "";
  const api = new URLSearchParams({ from, to });
  if (ownerId) api.set("ownerId", ownerId);
  if (status) api.set("status", status);
  return { vista, from, to, ownerId, status, api: String(api) };
}
