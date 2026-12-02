import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { authenticatedApi } from "@/lib/authenticated-api";
import { ReportResults } from "./report-results";
import type { Report } from "./report-table";

vi.mock("@/lib/authenticated-api", () => ({
  authenticatedApi: vi.fn(),
  apiError: async (response: Response) => ((await response.json()) as { error: { message: string } }).error.message,
}));
const api = vi.mocked(authenticatedApi);

const report: Report = {
  type: "negocios",
  title: "Negocios del periodo",
  filters: ["Periodo: 2026-11-01 a 2026-11-30"],
  generatedAt: "01/12/2026, 20:40",
  timezone: "America/Guayaquil",
  columns: [{ label: "Negocio" }, { label: "Fecha de cierre" }, { label: "Total", kind: "money" }, { label: "Tasa", kind: "percent" }],
  rows: [["=SUM(A1:A2)", null, "1234.50", 66.67]],
  totals: [["Total · 1 negocio", null, "1234.50", null]],
};

test("pinta filas y totales del API con formato de pantalla, sin alterar el texto guardado", async () => {
  api.mockResolvedValue(Response.json(report));
  render(await ReportResults({ type: "negocios", query: "from=2026-11-01&to=2026-11-30" }));
  expect(api).toHaveBeenCalledWith("/analytics/reports/negocios?from=2026-11-01&to=2026-11-30");
  const [, fila, total] = screen.getAllByRole("row") as [HTMLElement, HTMLElement, HTMLElement];
  expect(within(fila).getByText("=SUM(A1:A2)")).toBeInTheDocument();
  expect(within(fila).getByText("—")).toBeInTheDocument();
  expect(within(fila).getByText("66,67 %")).toBeInTheDocument();
  expect(within(total).getByText("Total · 1 negocio")).toBeInTheDocument();
  expect(within(total).getByText(/1\.?234,50/)).toHaveClass("is-num");
  expect(screen.getByText(/1 fila · máximo 5.000 por exportación/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Exportar PDF/ })).toHaveAttribute(
    "href",
    "/imprimir/reportes?vista=negocios&from=2026-11-01&to=2026-11-30",
  );
});

test("sin filas muestra el vacío y sin totales; un rechazo del API muestra su motivo", async () => {
  api.mockResolvedValue(Response.json({ ...report, rows: [] }));
  const view = render(await ReportResults({ type: "negocios", query: "" }));
  expect(screen.getByText("No hay negocios con estos filtros.")).toBeInTheDocument();
  expect(screen.queryByText("Total · 1 negocio")).not.toBeInTheDocument();
  view.unmount();
  api.mockResolvedValue(
    Response.json({ error: { message: "El reporte tiene 5001 filas y el máximo es 5000. Acota el periodo o los filtros." } }, { status: 400 }),
  );
  render(await ReportResults({ type: "negocios", query: "" }));
  expect(screen.getByRole("alert")).toHaveTextContent("máximo es 5000");
});
