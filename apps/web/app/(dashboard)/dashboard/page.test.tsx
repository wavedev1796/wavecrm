import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, type ReactElement } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { DashboardPanels } from "@/features/dashboard/dashboard-panels";
import { authenticatedApi } from "@/lib/authenticated-api";
import { currentUser } from "@/lib/server-data";
import DashboardPage from "./page";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), unstable_rethrow: vi.fn() }));
vi.mock("@/lib/server-data", () => ({ currentUser: vi.fn() }));
vi.mock("@/lib/authenticated-api", () => ({
  authenticatedApi: vi.fn(),
  apiError: async (response: Response) =>
    ((await response.json()) as { error?: { message: string } }).error?.message ?? "error",
}));
const api = vi.mocked(authenticatedApi);

const empty = {
  summary: { openDealsCount: 0, openSubtotal: "0.00", wonCount: 0, wonSubtotal: "0.00", wonTotalWithTax: "0.00", lostCount: 0, invoicedCount: 0, invoicedSubtotal: "0.00", winRate: null },
  funnel: [],
  losses: [],
  goals: { rows: [] },
};
function serve(analytics: Partial<Record<keyof typeof empty, unknown>> = {}, activities: unknown[] = []) {
  const data = { ...empty, ...analytics };
  api.mockImplementation(async (path: string) => {
    if (path.startsWith("/users")) return Response.json({ data: [{ id: "v1", name: "Ana" }] });
    if (path.startsWith("/activities")) return Response.json({ data: activities });
    const key = /^\/analytics\/(\w+)/.exec(path)![1] as keyof typeof empty;
    const body = data[key];
    return body instanceof Response ? body : Response.json(body);
  });
}
const panels = async (props = {}) =>
  render(
    await DashboardPanels({ from: "2026-11-01", to: "2026-11-30", ownerId: "", userId: "u1", admin: true, ...props }),
  );

/** La página entrega los paneles en un Suspense: se leen sus props sin renderizar el componente asíncrono. */
async function page(params: Record<string, string>) {
  const element = (await DashboardPage({ searchParams: Promise.resolve(params) })) as ReactElement<{ children: ReactElement[] }>;
  const suspense = element.props.children.find((child) => child?.type === Suspense) as ReactElement<{ children: ReactElement }>;
  const rest = { ...element, props: { ...element.props, children: element.props.children.filter((child) => child !== suspense) } };
  render(rest as ReactElement);
  return suspense.props.children.props as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  serve();
});

test("ADMIN filtra por vendedor y los periodos conservan ese filtro en la URL", async () => {
  vi.mocked(currentUser).mockResolvedValue({ id: "u1", role: "ADMIN" });
  const props = await page({ periodo: "anterior", ownerId: "v1" });
  expect(props).toMatchObject({ ownerId: "v1", admin: true });
  expect(screen.getByLabelText("Vendedor")).toHaveValue("v1");
  expect(screen.getByRole("link", { name: "Mes anterior" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Últimos 90 días" })).toHaveAttribute("href", "/dashboard?periodo=90dias&ownerId=v1");
});

test("un VENDEDOR no ve el filtro y el ownerId de la URL se ignora", async () => {
  vi.mocked(currentUser).mockResolvedValue({ id: "u1", role: "VENDEDOR" });
  const props = await page({ ownerId: "v1" });
  expect(props).toMatchObject({ ownerId: "", admin: false });
  expect(screen.queryByLabelText("Vendedor")).toBeNull();
  expect(api).not.toHaveBeenCalled();
});

test("personalizado muestra las fechas de la URL", async () => {
  vi.mocked(currentUser).mockResolvedValue({ id: "u1", role: "VENDEDOR" });
  await page({ periodo: "personalizado", from: "2026-10-05", to: "2026-10-20" });
  expect(screen.getByLabelText("Desde")).toHaveValue("2026-10-05");
  expect(screen.getByLabelText("Hasta")).toHaveValue("2026-10-20");
});

test("un rango invertido avisa una sola vez y no pide los paneles", async () => {
  vi.mocked(currentUser).mockResolvedValue({ id: "u1", role: "VENDEDOR" });
  render(await DashboardPage({ searchParams: Promise.resolve({ periodo: "personalizado", from: "2026-12-05", to: "2026-12-01" }) }));
  expect(screen.getByRole("alert")).toHaveTextContent("La fecha inicial debe ser anterior o igual a la final.");
  expect(api).not.toHaveBeenCalled();
});

test("todos los bloques del periodo piden los mismos filtros y cada KPI lleva a su detalle", async () => {
  serve({
    summary: { ...empty.summary, openDealsCount: 2, openSubtotal: "1200.00", wonCount: 1, wonSubtotal: "100.00", wonTotalWithTax: "115.00", lostCount: 3, winRate: 0.25 },
    funnel: [{ stageId: "s1", stage: "Propuesta", probability: 50, count: 2, subtotal: "1200.00" }],
    losses: [
      { lossReason: "COMPETITOR", count: 1, subtotal: "10.00" },
      { lossReason: "NO_BUDGET", count: 1, subtotal: "90.00" },
      { lossReason: "SIN_MOTIVO", count: 2, subtotal: "5.00" },
    ],
    goals: { rows: [{ userId: "v1", user: "Ana", goalAmount: "400.00", wonSubtotal: "100.00" }] },
  });
  await panels({ ownerId: "v1" });
  const query = "from=2026-11-01&to=2026-11-30&ownerId=v1";
  for (const block of ["summary", "funnel", "losses"]) expect(api).toHaveBeenCalledWith(`/analytics/${block}?${query}`);
  expect(api).toHaveBeenCalledWith("/analytics/goals?year=2026&month=11");

  const kpis = within(screen.getByRole("region", { name: "Indicadores del periodo" }));
  expect(kpis.getByRole("link", { name: /Pipeline abierto/ })).toHaveAttribute("href", `/reportes?vista=negocios&status=OPEN&${query}`);
  expect(kpis.getByRole("link", { name: /Tasa de cierre.*25.*1 de 4 cierres/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Propuesta.*50 % de probabilidad.*2 negocios/ })).toHaveAttribute("href", "/pipeline");
  // 1200 × 50 % del embudo visible.
  expect(screen.getByText("Pronóstico ponderado").nextElementSibling).toHaveTextContent("600,00");
  expect(screen.getByText(/25 ?% de avance/)).toBeInTheDocument();
  // Frecuencia primero y, a igualdad, monto.
  expect(screen.getAllByText(/Sin motivo|Falta de presupuesto|Competencia/).map((e) => e.textContent)).toEqual([
    "Sin motivo",
    "Falta de presupuesto",
    "Competencia",
  ]);
});

test("sin datos: vacíos explicados, tasa con guion y meta por configurar; sin alertas", async () => {
  await panels();
  expect(screen.getByRole("link", { name: /Tasa de cierre—/ })).toBeInTheDocument();
  expect(screen.getByText(/No hay negocios abiertos creados en este periodo/)).toBeInTheDocument();
  expect(screen.getByText("Ningún negocio perdido en este periodo.")).toBeInTheDocument();
  expect(screen.getByText("No tienes actividades vencidas ni para hoy.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Configurar metas" })).toHaveAttribute("href", "/configuracion");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("un bloque con error no tumba a los demás y se puede reintentar", async () => {
  serve({ funnel: Response.json({ error: { message: "Sin base de datos." } }, { status: 500 }) });
  await panels();
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("No pudimos cargar el embudo.Sin base de datos.");
  expect(screen.getByText("Ningún negocio perdido en este periodo.")).toBeInTheDocument();
  await userEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
  expect(refresh).toHaveBeenCalledOnce();
});

test("una caída de red se muestra como error con el mensaje de conexión", async () => {
  api.mockRejectedValue(new Error("ECONNREFUSED"));
  await panels();
  expect(screen.getAllByRole("alert")).toHaveLength(5);
  expect(screen.getAllByText(/No pudimos conectar con el servidor/)).toHaveLength(5);
});

test("los pendientes enlazan a su ficha y solo muestran cinco", async () => {
  const activity = (id: number, extra = {}) => ({
    id: `a${id}`, type: "CALL", status: "PENDING", subject: `Llamar ${id}`, dueAt: "2020-01-01T15:00:00.000Z",
    deal: null, contact: null, company: null, ...extra,
  });
  serve({}, [
    activity(1, { deal: { id: "d1", title: "Web" } }),
    activity(2, { contact: { id: "c1", firstName: "Ana", lastName: "Ruiz" } }),
    activity(3, { company: { id: "e1", name: "Andina" } }),
    activity(4), activity(5), activity(6),
  ]);
  await panels();
  expect(api).toHaveBeenCalledWith("/activities?status=PENDING&assigneeId=u1");
  const href = (name: RegExp) => screen.getByRole("link", { name }).getAttribute("href");
  expect([href(/Llamar 1.*Web.*Vencida/), href(/Llamar 2/), href(/Llamar 3/), href(/Llamar 4/)]).toEqual([
    "/pipeline/d1", "/contactos/c1", "/empresas/e1", "/actividades?assigneeId=u1",
  ]);
  expect(screen.queryByText("Llamar 6")).toBeNull();
  expect(screen.getByRole("link", { name: "1 más en la agenda" })).toBeInTheDocument();
});
