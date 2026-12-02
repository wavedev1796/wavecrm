// @vitest-environment node
import { expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ unstable_rethrow: vi.fn() }));
import { authenticatedApi } from "@/lib/authenticated-api";
import { GET } from "./route";

vi.mock("@/lib/authenticated-api", () => ({
  authenticatedApi: vi.fn(),
  apiError: async () => "Solo puedes consultar tus propios negocios.",
}));
const api = vi.mocked(authenticatedApi);
const get = (type: string, search = "") =>
  GET(new Request(`http://localhost/api/reportes/${type}${search}`), { params: Promise.resolve({ type }) });

test("reenvía al API solo los filtros del reporte y devuelve el CSV con su tipo y nombre", async () => {
  api.mockResolvedValue(
    new Response("csv", {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="r.csv"', "x-secret": "1" },
    }),
  );
  const response = await get("negocios", "?from=2026-11-01&to=2026-11-30&ownerId=v2&status=LOST&channel=WEB");
  expect(api).toHaveBeenCalledWith("/analytics/reports/negocios/export.csv?from=2026-11-01&to=2026-11-30&ownerId=v2&status=LOST");
  expect(await response.text()).toBe("csv");
  expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="r.csv"');
  expect(response.headers.get("x-secret")).toBeNull();
});

test("el rechazo del API conserva su estado y su mensaje; un tipo desconocido es 404 sin llamar al API", async () => {
  api.mockClear();
  api.mockResolvedValue(new Response(null, { status: 403 }));
  const forbidden = await get("negocios");
  expect(forbidden.status).toBe(403);
  expect(await forbidden.json()).toEqual({ error: "Solo puedes consultar tus propios negocios." });
  api.mockClear();
  expect((await get("otro")).status).toBe(404);
  expect(api).not.toHaveBeenCalled();
});

test("si el API no responde, 502", async () => {
  api.mockRejectedValue(new Error("ECONNREFUSED"));
  expect((await get("vendedores")).status).toBe(502);
});
