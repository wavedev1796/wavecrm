import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { authenticatedApi } from "@/lib/authenticated-api";
import ActividadesPage from "./actividades/page";
import ConfiguracionPage from "./configuracion/page";
import { ResumenPanel } from "../../features/analytics/resumen-panel";

vi.mock("@/lib/authenticated-api", () => ({
  authenticatedApi: vi.fn(async (path: string) => {
    if (path.startsWith("/activities")) return Response.json({ data: [], meta: { pending: 0, overdue: 0 } });
    if (path === "/auth/me") return Response.json({ id: "u1", role: "ADMIN" });
    if (path === "/settings") return Response.json({ taxRate: 12 });
    if (path.startsWith("/analytics/summary")) return Response.json({ openDealsCount: 0, openSubtotal: "0.00", openTotalWithTax: "0.00", wonCount: 0, wonSubtotal: "0.00", wonTotalWithTax: "0.00", lostCount: 0, lostSubtotal: "0.00", rejectedCount: 0, invoicedCount: 0, invoicedSubtotal: "0.00", winRate: null });
    if (path.startsWith("/analytics/forecast")) return Response.json({ openSubtotal: "0.00", weightedForecast: "0.00", wonMonthSubtotal: "0.00", byStage: [] });
    if (path.startsWith("/analytics/goals")) return Response.json({ year: 2026, month: 11, rows: [], totalGoal: "0.00", totalWonSubtotal: "0.00" });
    if (path.startsWith("/analytics/")) return Response.json([]);
    if (path.startsWith("/users")) return Response.json({ data: [] });
    return Response.json([{ id: "u1", name: "Ana" }]);
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  }),
}));
vi.mock("../../features/configuracion/actions", () => ({ saveSettingsAction: vi.fn() }));

test("la agenda de actividades carga una lista real y las otras secciones pendientes se anuncian", async () => {
  const activities = render(
    await ActividadesPage({ searchParams: Promise.resolve({}) }),
  );
  expect(
    screen.getByRole("heading", { name: "Agenda del equipo" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("No hay actividades en este rango"),
  ).toBeInTheDocument();
  activities.unmount();
  render(await ResumenPanel({ params: {}, from: "2026-11-01", to: "2026-11-30", users: null }));
  expect(screen.getByRole("heading", { name: "Embudo por etapa" })).toBeInTheDocument();
});

/** /auth/me dice el rol; /settings, el IVA general. */
function serveSettings(role: string) {
  vi.mocked(authenticatedApi).mockImplementation(async (path: string) =>
    path === "/auth/me"
      ? Response.json({ id: "u1", role })
      : path === "/settings"
        ? Response.json({ taxRate: 12 })
        : Response.json({ year: 2026, month: 11, rows: [], totalGoal: "0.00", totalWonSubtotal: "0.00" }),
  );
}

test("configuración: un administrador ve el IVA general guardado", async () => {
  serveSettings("ADMIN");
  render(await ConfiguracionPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByLabelText(/IVA general/)).toHaveValue("12");
});

test("configuración: quien no es administrador vuelve al pipeline", async () => {
  serveSettings("VENDEDOR");
  await expect(ConfiguracionPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT /pipeline");
});
