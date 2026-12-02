export const PERIODOS = ["mes", "anterior", "90dias", "personalizado"] as const;
export type Periodo = (typeof PERIODOS)[number];

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");
const iso = (date: Date) => date.toISOString().slice(0, 10);
/** Día que existe: descarta «ayer» y 2026-02-31. */
const isDay = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && iso(date) === value;
};

/** Filtros de /dashboard leídos de la URL. Sin periodo válido: el mes en curso, en hora de Ecuador (UTC-5). */
export function dashboardParams(raw: Params, now = Date.now()) {
  const today = iso(new Date(now - 5 * 3600e3));
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const ranges: Record<Periodo, [string, string]> = {
    mes: [`${today.slice(0, 8)}01`, today],
    anterior: [iso(new Date(Date.UTC(year, month - 1, 1))), iso(new Date(Date.UTC(year, month, 0)))],
    "90dias": [iso(new Date(Date.parse(today) - 89 * 864e5)), today],
    personalizado: [one(raw.from), one(raw.to)],
  };
  const periodo: Periodo = PERIODOS.find((p) => p === one(raw.periodo)) ?? "mes";
  // «Personalizado» recién elegido llega sin fechas: parte del mes en curso para que el formulario no salga vacío.
  if (!ranges.personalizado.every(isDay)) ranges.personalizado = ranges.mes;
  const [from, to] = ranges[periodo];
  return { periodo, from, to, ownerId: one(raw.ownerId) };
}

/** Monto ponderado del embudo visible: mismos negocios que el resto de indicadores. */
export const weightedForecast = (funnel: { subtotal: string; probability: number }[]) =>
  funnel.reduce((sum, row) => sum + (Number(row.subtotal) * row.probability) / 100, 0);

type Goals = { rows: { userId: string; user: string; goalAmount: string | null; wonSubtotal: string }[] };

/** Meta y avance del mes; con un vendedor elegido, solo los suyos. */
export function goalProgress(goals: Goals, ownerId: string) {
  const rows = ownerId ? goals.rows.filter((row) => row.userId === ownerId) : goals.rows;
  const goal = rows.reduce((sum, row) => sum + Number(row.goalAmount ?? 0), 0);
  const won = rows.reduce((sum, row) => sum + Number(row.wonSubtotal), 0);
  return { rows, goal, won, ratio: goal > 0 ? won / goal : null };
}

type Pending = { dueAt: string | null };

/** Vencidas y de hoy, en hora de Ecuador; las vencidas primero. Lo que no tiene fecha o es futuro no es accionable hoy. */
export function actionable<T extends Pending>(activities: T[], now = Date.now()) {
  const startOfToday = Date.parse(`${iso(new Date(now - 5 * 3600e3))}T05:00:00.000Z`);
  return activities
    .filter((a) => a.dueAt && Date.parse(a.dueAt) < startOfToday + 864e5)
    .map((a) => ({ ...a, overdue: Date.parse(a.dueAt!) < startOfToday }))
    .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!));
}
