import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ReportExport } from "./report-export";

afterEach(() => vi.unstubAllGlobals());

test("descarga el CSV del API con su nombre y muestra el progreso mientras tanto", async () => {
  let finish!: (response: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:csv");
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<ReportExport type="cierres" query="from=2026-11-01&to=2026-11-30" />);

  await userEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
  expect(fetchMock).toHaveBeenCalledWith("/api/reportes/cierres?from=2026-11-01&to=2026-11-30");
  expect(screen.getByRole("button", { name: /Generando CSV/ })).toBeDisabled();

  finish(
    new Response("csv", {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="wave-crm-cierres.csv"' },
    }),
  );
  expect(await screen.findByRole("button", { name: "Exportar CSV" })).toBeEnabled();
  expect(click).toHaveBeenCalled();
  expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("wave-crm-cierres.csv");
});

test("si el API rechaza el CSV muestra el motivo", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Solo puedes consultar tus propios negocios." }, { status: 403 })));
  render(<ReportExport type="negocios" query="" />);
  await userEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Solo puedes consultar tus propios negocios.");
});
