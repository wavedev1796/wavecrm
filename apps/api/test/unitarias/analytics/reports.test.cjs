const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} = require("@nestjs/common");
const { Prisma } = require("@wave/database");
const {
  AnalyticsService,
  MAX_REPORT_ROWS,
} = require("../../../dist/modules/analytics/analytics.service.js");
const { reportCsv, csvCell } = require("../../../dist/modules/analytics/report-csv.js");

const actor = (role = "ADMIN", sub = "admin") => ({ role, sub });
const period = { from: "2026-11-01", to: "2026-11-30" };
const deal = (id, status, value, extra = {}) => ({
  id,
  title: `Negocio ${id}`,
  status,
  value: new Prisma.Decimal(value),
  ownerId: "v1",
  owner: { id: "v1", name: "Ana" },
  contact: { firstName: "Luis", lastName: "Paz" },
  company: { name: "Acme" },
  createdAt: new Date("2026-11-05T12:00:00Z"),
  closedAt: new Date("2026-11-08T12:00:00Z"),
  updatedAt: new Date("2026-11-08T12:00:00Z"),
  lossReason: null,
  lossDetail: null,
  stageId: "s1",
  stage: { id: "s1", name: "Propuesta", position: 1, probability: 50 },
  items: [],
  quotes: [],
  ...extra,
});
const prisma = (deals, users = [{ id: "v1", name: "Ana" }]) => ({
  deal: { findMany: async () => deals, count: async () => deals.length },
  user: {
    findMany: async ({ where }) => users.filter((u) => !where.id || u.id === where.id),
    findUnique: async ({ where }) => users.find((u) => u.id === where.id) ?? null,
  },
  salesGoal: { findMany: async () => [{ userId: "v1", amount: new Prisma.Decimal(400) }] },
});

test("CSV neutraliza fórmulas, lleva BOM y metadatos, y no altera números", () => {
  for (const text of ["=SUM(A1:A2)", "+1", "-1", "@x", "\tx", "\rx"])
    assert.equal(csvCell(text), `"'${text}"`);
  assert.equal(csvCell("Hola \"Ana\""), '"Hola ""Ana"""');
  assert.equal(csvCell(-5), '"-5"');
  const csv = reportCsv({
    title: "Negocios del periodo",
    filters: ["Periodo: 2026-11-01 a 2026-11-30"],
    generatedAt: "01/12/2026, 20:40",
    timezone: "America/Guayaquil",
    columns: [{ label: "Negocio" }],
    rows: [["=SUM(A1:A2)"]],
    totals: [],
  });
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /"Generado";"01\/12\/2026, 20:40 \(America\/Guayaquil\)"/);
  assert.match(csv, /"'=SUM\(A1:A2\)"/);
});

test("negocios del periodo: filas, facturación y totales reconcilian; el título guardado no cambia", async () => {
  const rows = [
    deal("a", "WON", "100", {
      title: "=SUM(A1:A2)",
      quotes: [{ billing: { status: "FAILED" } }, { billing: { status: "AUTHORIZED" } }],
      items: [
        { quantity: new Prisma.Decimal(1), unitPrice: new Prisma.Decimal(100), taxRate: 15, discountRate: 0 },
      ],
    }),
    deal("b", "OPEN", "50", { company: null }),
    deal("c", "LOST", "20", { lossReason: "COMPETITOR" }),
  ];
  const report = await new AnalyticsService(prisma(rows)).report("negocios", period, actor());
  assert.equal(report.title, "Negocios del periodo");
  assert.equal(report.timezone, "America/Guayaquil");
  assert.deepEqual(report.filters, ["Periodo: 2026-11-01 a 2026-11-30", "Vendedor: Todo el equipo", "Estado: Todos"]);
  const won = report.rows.find((r) => r[3] === "Ganado");
  assert.deepEqual(won, ["=SUM(A1:A2)", "Luis Paz · Acme", "Propuesta", "Ganado", "Ana", "2026-11-08", "100.00", "15.00", "115.00", "Autorizada"]);
  assert.equal(report.rows.find((r) => r[3] === "Abierto")[5], null);
  assert.deepEqual(report.totals[0].slice(6, 9), ["170.00", "15.00", "185.00"]);
  assert.equal(rows[0].title, "=SUM(A1:A2)");

  const filtered = await new AnalyticsService(prisma(rows)).report("negocios", { ...period, status: "LOST" }, actor());
  assert.equal(filtered.rows.length, 1);
  assert.equal(filtered.filters[2], "Estado: Perdido");
});

test("ganados y perdidos: motivo de pérdida y totales por resultado", async () => {
  const rows = [
    deal("a", "WON", "100"),
    deal("b", "LOST", "30", { lossReason: "OTHER", lossDetail: "Precio" }),
    deal("c", "OPEN", "999"),
  ];
  const report = await new AnalyticsService(prisma(rows)).report("cierres", period, actor());
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows.find((r) => r[2] === "Perdido")[5], "Otro — Precio");
  assert.deepEqual(report.totals.map((t) => [t[0], t[6]]), [
    ["Ganados · 1", "100.00"],
    ["Perdidos · 1", "30.00"],
    ["Total · 2 cierres · tasa de cierre 50 %", "130.00"],
  ]);
});

test("rendimiento por vendedor: un VENDEDOR solo ve su fila y no puede pedir otra", async () => {
  const users = [{ id: "v1", name: "Ana" }, { id: "v2", name: "Beto" }];
  const service = new AnalyticsService(prisma([deal("a", "WON", "100")], users));
  const own = await service.report("vendedores", period, actor("VENDEDOR", "v1"));
  assert.deepEqual(own.rows, [["Ana", 0, 1, 0, 100, "100.00", "400.00", 25]]);
  assert.equal(own.filters[1], "Vendedor: Ana");
  await assert.rejects(
    service.report("vendedores", { ...period, ownerId: "v2" }, actor("VENDEDOR", "v1")),
    (error) => error instanceof ForbiddenException,
  );
  await assert.rejects(
    service.report("negocios", { ...period, ownerId: "v2" }, actor("VENDEDOR", "v1")),
    (error) => error instanceof ForbiddenException,
  );
});

test("un tipo desconocido es 404, también los nombres heredados de Object", async () => {
  const service = new AnalyticsService(prisma([]));
  for (const type of ["otro", "toString", "constructor", "__proto__"])
    await assert.rejects(service.report(type, period, actor()), (e) => e instanceof NotFoundException, type);
});

test("más de 5.000 filas es 400 y se rechaza contando, sin cargar los negocios", async () => {
  let loaded = 0;
  const p = prisma([]);
  p.deal = {
    count: async () => MAX_REPORT_ROWS + 1,
    findMany: async () => {
      loaded++;
      return [];
    },
  };
  await assert.rejects(
    new AnalyticsService(p).report("negocios", period, actor()),
    (e) => e instanceof BadRequestException && /5001 filas y el máximo es 5000/.test(e.message),
  );
  assert.equal(loaded, 0);
});

test("la base recibe el alcance, el periodo en hora de Ecuador y los estados del reporte", async () => {
  const wheres = [];
  const p = prisma([]);
  p.deal = {
    count: async ({ where }) => (wheres.push(where), 0),
    findMany: async ({ where }) => (wheres.push(where), []),
  };
  const service = new AnalyticsService(p);
  await service.report("negocios", { ...period, status: "LOST" }, actor("VENDEDOR", "v1"));
  const between = { gte: new Date("2026-11-01T05:00:00Z"), lt: new Date("2026-12-01T05:00:00Z") };
  const lost = {
    ownerId: "v1",
    OR: [{ status: "LOST", OR: [{ closedAt: between }, { closedAt: null, updatedAt: between }] }],
  };
  assert.deepEqual(wheres, [lost, lost]);
  wheres.length = 0;
  await service.report("cierres", period, actor());
  assert.deepEqual(wheres[0].OR.map((w) => w.status), ["WON", "LOST"]);
  wheres.length = 0;
  await service.report("negocios", period, actor());
  assert.deepEqual(wheres[0].OR[0], { status: "OPEN", createdAt: between });
  assert.equal(wheres[0].OR.length, 4);
});

test("con filtro de estado no se muestra una tasa de cierre, que siempre sería 0 o 100 %", async () => {
  const report = await new AnalyticsService(prisma([deal("a", "WON", "100"), deal("b", "LOST", "30")])).report(
    "cierres",
    { ...period, status: "WON" },
    actor(),
  );
  assert.equal(report.totals.at(-1)[0], "Total · 1 cierre");
});
