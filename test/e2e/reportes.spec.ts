import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { prisma } from "@wave/database";
import { createUser, login } from "./datos";

// Suficientes filas para que el PDF ocupe varias páginas A4; los importes son distintos para detectar una fila perdida.
const FILAS = 120;
const PERIODO = "from=2026-03-01&to=2026-03-31";
let seller: Awaited<ReturnType<typeof createUser>>;
let other: Awaited<ReturnType<typeof createUser>>;
let pipelineId: string;

test.beforeAll(async () => {
  seller = await createUser({ name: "Vendedora Reportes" });
  other = await createUser({ name: "Otro Reportes" });
  const pipeline = await prisma.pipeline.create({
    data: { name: "Reportes " + Date.now(), stages: { create: { name: "Cierre", position: 0, probability: 50 } } },
    include: { stages: true },
  });
  pipelineId = pipeline.id;
  const base = { pipelineId, stageId: pipeline.stages[0]!.id, status: "WON" as const };
  const closedAt = new Date("2026-03-15T15:00:00Z");
  await prisma.deal.createMany({
    data: [
      ...Array.from({ length: FILAS }, (_, i) => ({
        ...base,
        title: i ? `Fila ${String(i).padStart(3, "0")} con un título largo que ocupa dos o más líneas en la hoja` : "=SUM(A1:A2)",
        value: i + 1,
        ownerId: seller.id,
        closedAt,
      })),
      { ...base, title: "Negocio ajeno", value: 999, ownerId: other.id, closedAt },
    ],
  });
});

test.afterAll(async () => {
  if (pipelineId) {
    await prisma.deal.deleteMany({ where: { pipelineId } });
    await prisma.pipeline.delete({ where: { id: pipelineId } });
  }
  const ids = [seller?.id, other?.id].filter(Boolean);
  await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

test("un VENDEDOR ve, descarga e imprime solo lo suyo, con los mismos totales", async ({ page, context }, info) => {
  await login(page, seller.email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/reportes?vista=cierres&${PERIODO}`);
  const filas = page.locator(".report-table tbody tr");
  await expect(filas).toHaveCount(FILAS);
  await expect(page.getByText("Negocio ajeno")).toHaveCount(0);
  await expect(page.getByLabel("Vendedor")).toHaveCount(0);
  // 1 + 2 + … + 120 = 7.260
  await expect(page.locator(".report-table tfoot")).toContainText(/7\.?260,00/);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("wave-crm-cierres-2026-03-01-a-2026-03-31.csv");
  const csvPath = info.outputPath("reporte.csv");
  await download.saveAs(csvPath);
  const csv = readFileSync(csvPath, "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain(`"'=SUM(A1:A2)"`);
  expect(csv).toContain('"Filas";"120"');
  expect(csv).toContain('"7260.00"');
  expect(csv).not.toContain("Negocio ajeno");

  // El documento abre el diálogo de impresión al cargar: se anula para poder leerlo.
  await context.addInitScript(() => {
    window.print = () => {};
  });
  const [pdf] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "Exportar PDF" }).click()]);
  await expect(pdf.getByRole("heading", { name: "Ganados y perdidos" })).toBeVisible();
  await expect(pdf.locator(".report-table tbody tr")).toHaveCount(FILAS);
  await expect(pdf.locator(".report-table tfoot")).toContainText(/7\.?260,00/);
  await pdf.pdf({ path: info.outputPath("reporte.pdf"), preferCSSPageSize: true, printBackground: true });
});

test("un VENDEDOR no llega a lo ajeno cambiando la URL, ni en pantalla, ni en CSV, ni en PDF", async ({ page }) => {
  await login(page, seller.email);
  await expect(page).toHaveURL(/\/dashboard$/);
  const ajeno = `${PERIODO}&ownerId=${other.id}`;
  await page.goto(`/reportes?vista=negocios&${ajeno}`);
  await expect(page.getByText("Solo puedes consultar tus propios negocios.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar CSV" })).toHaveCount(0);
  const csv = await page.request.get(`/api/reportes/negocios?${ajeno}`);
  expect(csv.status()).toBe(403);
  await page.goto(`/imprimir/reportes?vista=negocios&${ajeno}`);
  await expect(page.getByText("Solo puedes consultar tus propios negocios.")).toBeVisible();
  await expect(page.getByText("Negocio ajeno")).toHaveCount(0);
});

test("las pestañas cambian de reporte sin desbordar la página en escritorio ni en móvil", async ({ page }) => {
  await login(page, seller.email);
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const width of [1366, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(`/reportes?vista=negocios&${PERIODO}`);
    await expect(page.locator(".report-table tbody tr")).toHaveCount(FILAS);
    for (const [tab, vista] of [["Ganados y perdidos", "cierres"], ["Rendimiento por vendedor", "vendedores"]]) {
      await page.getByRole("link", { name: tab, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`vista=${vista}`));
      await expect(page.locator(".report-table tfoot")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
  }
});
