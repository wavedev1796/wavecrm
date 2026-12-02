const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ForbiddenException } = require("@nestjs/common");
const { Prisma } = require("@wave/database");
const {
  AnalyticsService,
} = require("../../../dist/modules/analytics/analytics.service.js");

const actor = (role = "ADMIN", sub = "admin") => ({ role, sub });
const deal = (id, status, value, ownerId = "v1", extra = {}) => ({
  id,
  status,
  value: new Prisma.Decimal(value),
  ownerId,
  createdAt: new Date("2026-11-05T12:00:00Z"),
  closedAt: new Date("2026-11-08T12:00:00Z"),
  updatedAt: new Date("2026-11-08T12:00:00Z"),
  lossReason: null,
  stageId: "s1",
  stage: { id: "s1", name: "Propuesta", position: 1, probability: 50 },
  items: [],
  quotes: [],
  ...extra,
});
function prisma(deals) {
  return { deal: { findMany: async () => deals } };
}

test("summary reconcilia subtotal, IVA, cierres y factura autorizada en el periodo", async () => {
  const rows = [
    deal("open", "OPEN", "120", "v1", {
      items: [
        {
          quantity: new Prisma.Decimal(2),
          unitPrice: new Prisma.Decimal(10),
          taxRate: 0,
          discountRate: 0,
        },
        {
          quantity: new Prisma.Decimal(1),
          unitPrice: new Prisma.Decimal(100),
          taxRate: 15,
          discountRate: 0,
        },
      ],
    }),
    deal("won", "WON", "200", "v1", {
      quotes: [{ billing: { status: "AUTHORIZED" } }],
    }),
    deal("lost", "LOST", "50", "v1", { lossReason: "COMPETITOR" }),
    deal("rejected", "REJECTED", "25"),
  ];
  const result = await new AnalyticsService(prisma(rows)).summary(
    { from: "2026-11-01", to: "2026-11-30" },
    actor(),
  );
  assert.equal(result.openSubtotal, "120.00");
  assert.equal(result.openTotalWithTax, "135.00");
  assert.equal(result.wonSubtotal, "200.00");
  assert.equal(result.wonCount, 1);
  assert.equal(result.lostSubtotal, "50.00");
  assert.equal(result.rejectedCount, 1);
  assert.equal(result.invoicedCount, 1);
  assert.equal(result.invoicedSubtotal, "200.00");
  assert.equal(result.winRate, 0.5);
});

test("periodo sin datos devuelve ceros y winRate null", async () => {
  const result = await new AnalyticsService(prisma([])).summary(
    { from: "2026-11-01", to: "2026-11-30" },
    actor(),
  );
  assert.equal(result.openDealsCount, 0);
  assert.equal(result.openSubtotal, "0.00");
  assert.equal(result.wonCount, 0);
  assert.equal(result.lostCount, 0);
  assert.equal(result.winRate, null);
});

test("vendedor queda limitado al propietario y recibe 403 si pide otro ownerId", async () => {
  const service = new AnalyticsService(prisma([]));
  await assert.rejects(
    service.summary({ ownerId: "v2" }, actor("VENDEDOR", "v1")),
    (error) => error instanceof ForbiddenException,
  );
});

test("pronóstico pondera los negocios abiertos y separa el ganado del mes", async () => {
  const rows = [
    deal("open", "OPEN", "101.25", "v1", {
      stage: { id: "s1", name: "Propuesta", position: 1, probability: 40 },
    }),
    // "Ganado del mes" es el mes en curso: la fecha fija de deal() rompía la prueba al cambiar de mes.
    deal("won", "WON", "50", "v1", { closedAt: new Date() }),
  ];
  const result = await new AnalyticsService(prisma(rows)).forecast({}, actor());
  assert.equal(result.openSubtotal, "101.25");
  assert.equal(result.weightedForecast, "40.50");
  assert.equal(result.wonMonthSubtotal, "50.00");
  assert.equal(result.byStage[0].probability, 40);
});

test("forecast suma la ponderación exacta antes de redondear el total", async () => {
  const rows = ["a", "b", "c"].map((id) =>
    deal("open-" + id, "OPEN", "0.01", "v1", {
      stage: { id: "s1", name: "Inicial", position: 0, probability: 50 },
    }),
  );
  const result = await new AnalyticsService(prisma(rows)).forecast({}, actor());
  assert.equal(result.weightedForecast, "0.02");
  assert.equal(result.byStage[0].weightedForecast, "0.02");
});

test("avance mensual usa negocios actualmente WON con closedAt en hora de Ecuador", async () => {
  const p = {
    user: { findMany: async () => [{ id: "v1", name: "Vendedora" }] },
    salesGoal: {
      findMany: async () => [
        { userId: "v1", amount: new Prisma.Decimal(1000) },
      ],
    },
    deal: { findMany: async () => [deal("won", "WON", "250")] },
  };
  const result = await new AnalyticsService(p).goals(
    { year: 2026, month: 11 },
    actor(),
  );
  assert.deepEqual(result.rows, [
    {
      userId: "v1",
      user: "Vendedora",
      goalAmount: "1000.00",
      wonSubtotal: "250.00",
      progressPercent: 25,
    },
  ]);
  assert.equal(result.totalProgressPercent, 25);
});

test("ADMIN guarda una meta y deja auditoría; VENDEDOR no puede cambiarla", async () => {
  const audit = [];
  let saved = null;
  const p = {
    user: { findFirst: async () => ({ id: "v1" }) },
    salesGoal: {
      findUnique: async () => null,
      upsert: async ({ create }) =>
        (saved = {
          id: "goal1",
          ...create,
          amount: new Prisma.Decimal(create.amount),
        }),
    },
    auditLog: { create: async ({ data }) => audit.push(data) },
    $transaction: async (fn) => fn(p),
  };
  const service = new AnalyticsService(p);
  await assert.rejects(
    service.upsertGoal(
      { userId: "v1", year: 2026, month: 11, amount: 500 },
      actor("VENDEDOR", "v1"),
    ),
    (error) => error instanceof ForbiddenException,
  );
  assert.deepEqual(
    await service.upsertGoal(
      { userId: "v1", year: 2026, month: 11, amount: 500 },
      actor(),
    ),
    { id: "goal1", userId: "v1", year: 2026, month: 11, amount: "500.00" },
  );
  assert.equal(audit[0].entityType, "SalesGoal");
  assert.equal(audit[0].changes.amount.to, "500.00");
});
