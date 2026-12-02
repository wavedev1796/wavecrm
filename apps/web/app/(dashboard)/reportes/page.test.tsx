import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { authenticatedApi } from "@/lib/authenticated-api";
import { currentUser } from "@/lib/server-data";
import ReportesPage from "./page";

vi.mock("@/lib/authenticated-api", () => ({
  authenticatedApi: vi.fn(async () => Response.json({ data: [{ id: "v1", name: "Ana" }] })),
}));
vi.mock("@/lib/server-data", () => ({ currentUser: vi.fn() }));
// Los componentes async no se resuelven dentro de <Suspense> en jsdom: se prueban aparte.
vi.mock("@/features/reportes/report-results", () => ({
  ReportResults: ({ type, query }: { type: string; query: string }) => <p>{`resultados ${type} ${query}`}</p>,
}));
vi.mock("@/features/analytics/resumen-panel", () => ({ ResumenPanel: () => <p>panel resumen</p> }));

const page = (params: Record<string, string>) => ReportesPage({ searchParams: Promise.resolve(params) });

test("ADMIN: pestañas, filtros de vendedor y estado, y la consulta exacta que va al API", async () => {
  vi.mocked(currentUser).mockResolvedValue({ role: "ADMIN" } as never);
  render(await page({ vista: "negocios", from: "2026-11-01", to: "2026-11-30", ownerId: "v1", status: "WON", pipelineId: "x" }));
  expect(screen.getByText("resultados negocios from=2026-11-01&to=2026-11-30&ownerId=v1&status=WON")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Negocios" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Rendimiento por vendedor" })).toHaveAttribute(
    "href",
    "/reportes?vista=vendedores&from=2026-11-01&to=2026-11-30&ownerId=v1",
  );
  expect(screen.getByLabelText("Vendedor")).toHaveValue("v1");
  expect(screen.getByLabelText("Estado")).toHaveValue("WON");
  expect(authenticatedApi).toHaveBeenCalledWith("/users?status=active&role=VENDEDOR&limit=100&page=1");
});

test("VENDEDOR: sin filtro de vendedor; rendimiento ignora el estado y Resumen muestra el panel", async () => {
  vi.mocked(currentUser).mockResolvedValue({ role: "VENDEDOR" } as never);
  vi.mocked(authenticatedApi).mockClear();
  const view = render(await page({ vista: "vendedores", from: "2026-11-01", to: "2026-11-30", status: "WON" }));
  expect(screen.getByText("resultados vendedores from=2026-11-01&to=2026-11-30")).toBeInTheDocument();
  expect(screen.queryByLabelText("Vendedor")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Estado")).not.toBeInTheDocument();
  expect(authenticatedApi).not.toHaveBeenCalled();
  view.unmount();
  render(await page({ vista: "resumen" }));
  expect(screen.getByText("panel resumen")).toBeInTheDocument();
});

test("ganados y perdidos solo ofrece esos dos estados; fechas inválidas vuelven al mes en curso", async () => {
  vi.mocked(currentUser).mockResolvedValue({ role: "VENDEDOR" } as never);
  render(await page({ vista: "cierres", from: "ayer" }));
  const options = [...(screen.getByLabelText("Estado") as HTMLSelectElement).options].map((o) => o.text);
  expect(options).toEqual(["Todos", "Ganado", "Perdido"]);
  expect(screen.getByText(/^resultados cierres from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/)).toBeInTheDocument();
});
