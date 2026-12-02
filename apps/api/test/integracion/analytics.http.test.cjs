const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const {
  PASSWORD,
  createUser,
} = require("../../../../test/datos-de-prueba.cjs");
const { startApi } = require("./api.cjs");

let api,
  admin,
  seller,
  other,
  adminToken,
  sellerToken,
  otherToken,
  pipeline,
  deal,
  goal;
const today = new Date(Date.now() - 5 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);
const login = async (user) =>
  (
    await api.call("/auth/login", {
      method: "POST",
      body: { email: user.email, password: PASSWORD },
    })
  ).body.accessToken;
const as = (token, path, options = {}) => api.call(path, { ...options, token });

before(async () => {
  api = await startApi();
  admin = await createUser(api.prisma, {
    role: "ADMIN",
    name: "Admin Analítica",
  });
  seller = await createUser(api.prisma, { name: "Vendedor Analítica" });
  other = await createUser(api.prisma, { name: "Otro Analítica" });
  [adminToken, sellerToken, otherToken] = await Promise.all([
    login(admin),
    login(seller),
    login(other),
  ]);
  pipeline = await api.prisma.pipeline.create({
    data: {
      name: `Analítica ${Date.now()}`,
      stages: { create: { name: "Inicial", position: 0, probability: 40 } },
    },
    include: { stages: true },
  });
  deal = await api.prisma.deal.create({
    data: {
      title: "Negocio analítica",
      value: 100,
      pipelineId: pipeline.id,
      stageId: pipeline.stages[0].id,
      ownerId: seller.id,
      createdAt: new Date(),
      items: {
        create: [
          {
            description: "Servicio",
            quantity: 1,
            unitPrice: 100,
            taxRate: 15,
            position: 0,
          },
        ],
      },
    },
  });
});

after(async () => {
  if (!api) return;
  if (goal) await api.prisma.salesGoal.deleteMany({ where: { id: goal.id } });
  if (goal)
    await api.prisma.auditLog.deleteMany({
      where: { entityType: "SalesGoal", entityId: goal.id },
    });
  if (deal) await api.prisma.deal.deleteMany({ where: { id: deal.id } });
  if (pipeline)
    await api.prisma.pipeline.deleteMany({ where: { id: pipeline.id } });
  await api.prisma.auditLog.deleteMany({
    where: { userId: { in: [admin.id, seller.id, other.id] } },
  });
  await api.prisma.user.deleteMany({
    where: { id: { in: [admin.id, seller.id, other.id] } },
  });
  await api.close();
});

test("analytics aplica JWT, filtros temporales Ecuador, montos de líneas y límites por vendedor", async () => {
  assert.equal(
    (await api.call(`/analytics/summary?from=${today}&to=${today}`)).status,
    401,
  );
  const own = await as(
    sellerToken,
    `/analytics/summary?from=${today}&to=${today}`,
  );
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.equal(own.body.openSubtotal, "100.00");
  assert.equal(own.body.openTotalWithTax, "115.00");
  assert.equal(own.body.timezone, "America/Guayaquil");
  assert.equal(
    (await as(sellerToken, `/analytics/summary?ownerId=${other.id}`)).status,
    403,
  );
  assert.equal(
    (await as(otherToken, `/analytics/summary?from=${today}&to=${today}`)).body
      .openDealsCount,
    0,
  );
});

test("CRM-34: el CSV neutraliza fórmulas sin tocar la BD y el VENDEDOR no exporta filas ajenas", async () => {
  await api.prisma.deal.update({ where: { id: deal.id }, data: { title: "=SUM(A1:A2)" } });
  const query = `from=${today}&to=${today}`;
  const csv = await fetch(`${api.base}/analytics/reports/negocios/export.csv?${query}`, {
    headers: { Authorization: `Bearer ${sellerToken}` },
  });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv; charset=utf-8/);
  assert.match(csv.headers.get("content-disposition"), /attachment; filename="wave-crm-negocios-/);
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await csv.arrayBuffer());
  assert.equal(text.charCodeAt(0), 0xfeff);
  assert.match(text, /"'=SUM\(A1:A2\)"/);
  assert.match(text, /America\/Guayaquil/);
  assert.equal((await api.prisma.deal.findUnique({ where: { id: deal.id } })).title, "=SUM(A1:A2)");

  const screen = await as(sellerToken, `/analytics/reports/negocios?${query}`);
  assert.equal(screen.status, 200, JSON.stringify(screen.body));
  assert.equal(screen.body.rows.length, 1);
  assert.equal(
    (await as(sellerToken, `/analytics/reports/negocios?${query}&ownerId=${other.id}`)).status,
    403,
  );
  assert.equal(
    (await as(otherToken, `/analytics/reports/negocios?${query}`)).body.rows.length,
    0,
  );
  assert.equal((await as(sellerToken, `/analytics/reports/otro?${query}`)).status, 404);
});

test("metas: solo ADMIN configura, queda auditado y VENDEDOR consulta su propia fila", async () => {
  assert.equal(
    (
      await as(sellerToken, "/analytics/goals", {
        method: "PUT",
        body: { userId: seller.id, year: 2026, month: 11, amount: 1000 },
      })
    ).status,
    403,
  );
  const saved = await as(adminToken, "/analytics/goals", {
    method: "PUT",
    body: { userId: seller.id, year: 2026, month: 11, amount: 1000 },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  goal = saved.body;
  const view = await as(sellerToken, "/analytics/goals?year=2026&month=11");
  assert.equal(view.status, 200);
  assert.deepEqual(
    view.body.rows.map((row) => row.userId),
    [seller.id],
  );
  assert.equal(view.body.rows[0].goalAmount, "1000.00");
  assert.equal(
    await api.prisma.auditLog.count({
      where: { entityType: "SalesGoal", entityId: goal.id, userId: admin.id },
    }),
    1,
  );
});
