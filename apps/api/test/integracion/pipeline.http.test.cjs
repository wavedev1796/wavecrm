const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { startApi } = require("./api.cjs");
const {
  cedulaDePrueba,
  createUser,
  PASSWORD,
  rucDePrueba,
} = require("../../../../test/datos-de-prueba.cjs");

let api,
  user,
  other,
  inactive,
  admin,
  adminToken,
  otherToken,
  contact,
  token,
  pipeline,
  foreign,
  stage,
  won,
  foreignStage,
  company,
  deal;
const pipelines = [];
const call = (path, options = {}) => api.call(path, { ...options, token });
const asAdmin = (path, options = {}) => api.call(path, { ...options, token: adminToken });
// Hoy en Ecuador (UTC-5), como ecuadorToday() del API.
const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10) + "T00:00:00.000Z";
const nextMonth = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) + "T00:00:00.000Z";
/** La ficha ya no trae historial (CRM-25): actividades y eventos se leen de la línea de tiempo. */
const timeline = async (path) => (await asAdmin(path + "/timeline?limit=50")).body.data;
const closures = async (path) => (await timeline(path)).filter((e) => e.kind === "EVENT").map((e) => e.event);
const activities = async (path) => (await timeline(path)).filter((e) => e.kind === "ACTIVITY").map((e) => e.activity);
const codes = (response) => (response.body.error?.errors ?? response.body.pending ?? []).map((p) => p.code);
before(async () => {
  api = await startApi();
  user = await createUser(api.prisma, { name: "Vendedor Pipeline" });
  other = await createUser(api.prisma, { name: "Responsable Pipeline" });
  inactive = await createUser(api.prisma, {
    name: "Inactivo Pipeline",
    active: false,
  });
  const login = await api.call("/auth/login", {
    method: "POST",
    body: { email: user.email, password: PASSWORD },
  });
  assert.equal(login.status, 200);
  token = login.body.accessToken;
  admin = await createUser(api.prisma, { name: "Admin Pipeline", role: "ADMIN" });
  const adminLogin = await api.call("/auth/login", {
    method: "POST",
    body: { email: admin.email, password: PASSWORD },
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.accessToken;
  const otherLogin = await api.call("/auth/login", {
    method: "POST",
    body: { email: other.email, password: PASSWORD },
  });
  otherToken = otherLogin.body.accessToken;
  contact = await api.prisma.contact.create({
    data: {
      firstName: "Ana",
      lastName: "Requisitos",
      documentType: "CEDULA",
      documentId: cedulaDePrueba(),
      email: "ana.requisitos@example.com",
      ownerId: user.id,
    },
  });
  company = await api.prisma.company.create({
    data: { name: "Empresa Pipeline", taxId: rucDePrueba(), ownerId: user.id },
  });
});
after(async () => {
  if (!api) return;
  const dealIds = (
    await api.prisma.deal.findMany({
      where: { pipelineId: { in: pipelines } },
      select: { id: true },
    })
  ).map((d) => d.id);
  if (deal) dealIds.push(deal);
  await api.prisma.auditLog.deleteMany({
    where: { entityType: "Deal", entityId: { in: dealIds } },
  });
  for (const id of pipelines) {
    await api.prisma.deal.deleteMany({ where: { pipelineId: id } });
  }
  for (const id of pipelines)
    await api.prisma.pipeline.deleteMany({ where: { id } });
  if (contact) await api.prisma.contact.deleteMany({ where: { id: contact.id } });
  if (company)
    await api.prisma.company.deleteMany({ where: { id: company.id } });
  const ids = [user, other, inactive, admin].filter(Boolean).map((u) => u.id);
  await api.prisma.user.deleteMany({ where: { id: { in: ids } } });
  await api.close();
});
test("pipeline exige autenticacion y expone solo responsables activos a vendedores", async () => {
  assert.equal((await api.call("/pipelines")).status, 401);
  assert.equal((await api.call("/deals/board")).status, 401);
  const owners = await call("/pipeline/owners");
  assert.equal(owners.status, 200);
  assert.ok(owners.body.some((o) => o.id === other.id));
  assert.ok(!owners.body.some((o) => o.id === inactive.id));
  assert.ok(
    owners.body.every((o) => Object.keys(o).sort().join() === "id,name"),
  );
});
test("configura pipelines y etapas y rechaza probabilidades invalidas", async () => {
  for (const name of ["Pipeline Prueba", "Pipeline Alterno"]) {
    const created = await call("/pipelines", {
      method: "POST",
      body: { name },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    pipelines.push(created.body.id);
  }
  [pipeline, foreign] = pipelines;
  const a = await call("/pipelines/" + pipeline + "/stages", {
    method: "POST",
    body: { name: "Inicial", position: 0, probability: 10, color: "#2f6f8f" },
  });
  const b = await call("/pipelines/" + pipeline + "/stages", {
    method: "POST",
    body: { name: "Ganado", position: 1, probability: 100 },
  });
  const c = await call("/pipelines/" + foreign + "/stages", {
    method: "POST",
    body: { name: "Otra", position: 0, probability: 10 },
  });
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.equal(c.status, 201);
  stage = a.body.id;
  won = b.body.id;
  foreignStage = c.body.id;
  assert.equal(
    (
      await call("/stages/" + stage, {
        method: "PATCH",
        body: { probability: 101 },
      })
    ).status,
    400,
  );
  const swap = await call("/stages/" + won, {
    method: "PATCH",
    body: { position: 0 },
  });
  assert.equal(swap.status, 200, JSON.stringify(swap.body));
  const all = await call("/pipelines");
  const ordered = all.body.find((p) => p.id === pipeline).stages;
  assert.deepEqual(
    ordered.map((s) => s.id),
    [won, stage],
  );
  assert.equal(
    (
      await call("/pipelines/" + foreign, {
        method: "PATCH",
        body: { name: "Otro embudo" },
      })
    ).status,
    200,
  );
});
test("alta real persiste negocio USD y su historial en la misma transaccion", async () => {
  const created = await call("/deals", {
    method: "POST",
    body: {
      title: "Contrato real",
      value: 120.55,
      pipelineId: pipeline,
      stageId: stage,
      companyId: company.id,
      expectedClose: "2026-10-22T00:00:00.000Z",
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  deal = created.body.id;
  assert.equal(created.body.currency, "USD");
  assert.equal(created.body.value, "120.55");
  assert.equal(created.body.owner.id, user.id);
  assert.equal(created.body.expectedClose, "2026-10-22T00:00:00.000Z");
  const history = await call("/deals/" + deal + "/history");
  assert.equal(history.body.length, 1);
  assert.equal(history.body[0].fromStageId, null);
  assert.equal(history.body[0].changedById, user.id);
});
test("CRM-106: alta sin monto con canal WhatsApp crea la primera interacción y filtra por canal", async () => {
  const created = await call("/deals", {
    method: "POST",
    body: {
      title: "Origen WhatsApp",
      pipelineId: pipeline,
      stageId: stage,
      companyId: company.id,
      channel: "WHATSAPP",
      contactedAt: today,
      description: "Pidió precios por WhatsApp",
      priority: "HIGH",
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(
    [created.body.value, created.body.channel, created.body.priority],
    [null, "WHATSAPP", "HIGH"],
  );
  const first = await activities("/deals/" + created.body.id);
  assert.deepEqual(
    first.map((a) => [a.type, a.status, a.description]),
    [["WHATSAPP", "COMPLETED", "Pidió precios por WhatsApp"]],
  );
  const listed = await call(`/deals?pipelineId=${pipeline}&channel=WHATSAPP`);
  assert.deepEqual(listed.body.data.map((d) => d.id), [created.body.id]);
  // Las pruebas siguientes cuentan los negocios de este pipeline.
  assert.equal((await call("/deals/" + created.body.id, { method: "DELETE" })).status, 200);
});
test("rechaza fechas, montos, relaciones y responsables invalidos sin altas parciales", async () => {
  const base = {
    title: "Validacion",
    value: 20,
    pipelineId: pipeline,
    stageId: stage,
    companyId: company.id,
  };
  for (const extra of [
    { value: -1 },
    { value: 1.001 },
    { expectedClose: "no-fecha" },
    { expectedClose: "2026-02-31" },
    { title: "   " },
    { stageId: foreignStage },
    { companyId: null },
  ]) {
    const result = await call("/deals", {
      method: "POST",
      body: { ...base, ...extra },
    });
    assert.equal(result.status, 400, JSON.stringify(result.body));
  }
  // CRM-105: solo un ADMIN asigna a otra persona, y ni él a una cuenta inactiva.
  const toOther = { method: "POST", body: { ...base, ownerId: other.id } };
  assert.equal((await call("/deals", toOther)).status, 403);
  const toInactive = { method: "POST", body: { ...base, ownerId: inactive.id } };
  assert.equal((await asAdmin("/deals", toInactive)).status, 400);
  assert.equal(
    (
      await call("/deals", {
        method: "POST",
        body: { ...base, companyId: "missing-company" },
      })
    ).status,
    409,
  );
  assert.equal(
    await api.prisma.deal.count({ where: { pipelineId: pipeline } }),
    1,
  );
});
test("CRM-20: productos recalculan el valor y rechazan filas invalidas sin guardar", async () => {
  const items = [
    { description: "Pagina web", quantity: 1, unitPrice: 100.55, taxRate: 15, discountRate: 10 },
    { description: "Hosting", quantity: 2, unitPrice: 10, taxRate: 0 },
  ];
  for (const bad of [
    [{ ...items[0], quantity: 0 }],
    [{ ...items[0], taxRate: 101 }],
    [{ ...items[0], taxRate: 12.5 }],
    [{ ...items[0], description: " " }],
    [{ ...items[0], color: "rojo" }],
    Array.from({ length: 101 }, () => items[1]),
  ]) {
    const rejected = await call("/deals/" + deal + "/items", {
      method: "PUT",
      body: { items: bad },
    });
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
    assert.ok(!/Solicitud inválida/.test(JSON.stringify(rejected.body)));
  }
  const tooPricey = await call("/deals/" + deal + "/items", {
    method: "PUT",
    body: { items: [{ ...items[0], unitPrice: 1e12 }] },
  });
  assert.equal(tooPricey.status, 400);
  assert.match(JSON.stringify(tooPricey.body), /El precio máximo es/);
  assert.equal(await api.prisma.dealItem.count({ where: { dealId: deal } }), 0);
  const saved = await call("/deals/" + deal + "/items", {
    method: "PUT",
    body: { items },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.value, "110.5");
  assert.deepEqual(
    saved.body.items.map((i) => [i.description, i.quantity, i.position]),
    [
      ["Pagina web", "1", 0],
      ["Hosting", "2", 1],
    ],
  );
  const manual = await call("/deals/" + deal, {
    method: "PATCH",
    body: { value: 5 },
  });
  assert.equal(manual.status, 400);
  const board = await call("/deals/board?pipelineId=" + pipeline);
  const card = board.body.stages
    .flatMap((s) => s.deals)
    .find((d) => d.id === deal);
  assert.equal(card._count.items, 2);
});
test("ambas rutas de movimiento exigen la propuesta aceptada, registran historial y solo ADMIN reabre", async () => {
  const path = "/deals/" + deal;
  const blocked = await call(path + "/move", { method: "PATCH", body: { stageId: won } });
  assert.equal(blocked.status, 422, JSON.stringify(blocked.body));
  // Ganar pide, en orden, viabilidad (P4), propuesta aceptada, fecha real y al final el pago comprobado (P8).
  assert.deepEqual(codes(blocked), ["VIABILITY", "ACCEPTANCE", "CLOSED_AT", "PAYMENT_CONFIRMED"]);
  const requestKey = randomUUID();
  const proposalBody = { requestKey, validUntil: nextMonth };
  const proposal = await call(path + "/quotes", { method: "POST", body: proposalBody });
  assert.equal(proposal.status, 201, JSON.stringify(proposal.body));
  const rejectedQuote = proposal.body.quotes.find((q) => q.status === "SENT");
  assert.equal(rejectedQuote.version, 1);
  assert.deepEqual([rejectedQuote.status, rejectedQuote.total], ["SENT", "124.08"]);
  const retriedProposal = await call(path + "/quotes", { method: "POST", body: proposalBody });
  assert.equal(retriedProposal.status, 201);
  assert.equal(await api.prisma.quote.count({ where: { dealId: deal } }), 1);
  assert.equal((await call("/quotes")).status, 200);
  const detail = await call("/quotes/" + rejectedQuote.id);
  assert.equal(detail.body.number, rejectedQuote.number);
  assert.equal(detail.body.requestKey, undefined);
  assert.equal((await api.prisma.quote.findUnique({ where: { id: rejectedQuote.id } })).requestKey, requestKey);
  const rejected = await call(path + "/quotes/" + rejectedQuote.id + "/reject", {
    method: "POST",
    body: { rejectedAt: today, rejectionNote: "El cliente eligió otra alternativa" },
  });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal((await call(path + "/quotes/" + rejectedQuote.id + "/reject", {
    method: "POST",
    body: { rejectedAt: today, rejectionNote: "Repetido" },
  })).status, 409);
  const proposal2 = await call(path + "/quotes", { method: "POST", body: { requestKey: randomUUID(), validUntil: nextMonth } });
  const sent = proposal2.body.quotes.find((q) => q.status === "SENT");
  assert.equal(sent.version, 2);
  assert.match(sent.number, /^COT-\d{6}$/);
  assert.deepEqual([sent.status, sent.total], ["SENT", "124.08"]);
  assert.equal((await api.call("/quotes", { token: otherToken })).body.data.length, 0);
  assert.equal((await api.call("/quotes/" + sent.id, { token: otherToken })).status, 404);
  assert.equal((await api.call(path + "/quotes", {
    token: otherToken,
    method: "POST",
    body: { requestKey: randomUUID(), validUntil: nextMonth },
  })).status, 404);
  assert.equal((await call("/quotes")).body.data.every((q) => q.requestKey === undefined), true);
  const accepted = await call(path + "/quotes/" + sent.id + "/accept", {
    method: "POST",
    body: { acceptedAt: today, acceptanceNote: "Orden de compra 55 por correo" },
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.equal((await call(path + "/quotes/" + sent.id + "/accept", {
    method: "POST",
    body: { acceptedAt: today, acceptanceNote: "Segunda vez" },
  })).status, 409);
  // P4 y P8 (2026-11-13): ganar exige viabilidad con evidencia y la respuesta «¿Se comprobó el pago?» = Sí.
  const viability = await call(path, {
    method: "PATCH",
    body: { viable: true, viabilityNote: "Orden de compra 55 confirmada por el cliente" },
  });
  assert.equal(viability.status, 200, JSON.stringify(viability.body));
  // P3: la edición queda en el historial con el antes y el después de cada campo.
  const [edited] = (await closures(path)).filter((e) => e.action === "UPDATED");
  assert.deepEqual(edited.changes.viable, { from: null, to: true });
  assert.equal(edited.changes.viabilityNote.to, "Orden de compra 55 confirmada por el cliente");
  // CRM-105: aceptada ≠ aprobada. Observar exige motivo, deja el negocio abierto y el vendedor reenvía.
  const win = { stageId: won, fromStageId: stage, closedAt: today, paymentConfirmed: true };
  const approval = path + "/quotes/" + sent.id + "/approval";
  const assertBlocked = async () => {
    for (const [route, method, body] of [
      ["/move", "PATCH", win],
      ["/win", "POST", { closedAt: today, paymentConfirmed: true }],
    ]) {
      const blockedWin = await call(path + route, { method, body });
      assert.equal(blockedWin.status, 409, JSON.stringify(blockedWin.body));
      assert.equal(
        blockedWin.body.error.message,
        "Requiere aprobación del administrador antes de cerrar como ganado.",
      );
    }
  };
  await assertBlocked();
  assert.ok(api.inbox.some((m) => m.kind === "win-approval" && m.email === admin.email && m.quoteNumber === sent.number));
  const pending = await asAdmin("/deals/board?pipelineId=" + pipeline + "&approval=PENDING_APPROVAL");
  assert.deepEqual(
    pending.body.stages.flatMap((s) => s.deals).map((d) => [d.id, d.approvalStatus]),
    [[deal, "PENDING_APPROVAL"]],
  );
  const pendingQuotes = await asAdmin("/quotes?approval=PENDING_APPROVAL&dealId=" + deal);
  assert.deepEqual(pendingQuotes.body.data.map((q) => q.id), [sent.id]);
  assert.equal((await call(approval + "/approve", { method: "POST", body: {} })).status, 403);
  assert.equal((await call(approval, { method: "POST" })).status, 409);
  assert.equal((await asAdmin(approval + "/reject", { method: "POST", body: { reason: " " } })).status, 400);
  const observed = await asAdmin(approval + "/reject", { method: "POST", body: { reason: "Falta el descuento pactado" } });
  assert.equal(observed.status, 200, JSON.stringify(observed.body));
  assert.equal(observed.body.status, "OPEN");
  const observedQuote = (await call(path)).body.quotes.find((q) => q.id === sent.id);
  assert.deepEqual([observedQuote.approvalStatus, observedQuote.approvalNote], ["REJECTED", "Falta el descuento pactado"]);
  await assertBlocked();
  assert.equal((await call(approval, { method: "POST" })).status, 200);
  const approved = await asAdmin(approval + "/approve", { method: "POST", body: { note: "Correcto" } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const approvedQuote = approved.body.quotes.find((q) => q.id === sent.id);
  assert.deepEqual(
    [approvedQuote.approvalStatus, approvedQuote.approvedBy.id, approvedQuote.approvalNote],
    ["APPROVED", admin.id, "Correcto"],
  );
  assert.ok(approvedQuote.approvedAt);
  const unpaid = await call(path + "/move", {
    method: "PATCH",
    body: { stageId: won, fromStageId: stage, closedAt: today, paymentConfirmed: false },
  });
  assert.deepEqual(codes(unpaid), ["PAYMENT_CONFIRMED"]);
  const moved = await call(path + "/move", {
    method: "PATCH",
    body: win,
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.status, "WON");
  assert.equal(moved.body.closedAt, today);
  const approvalEvents = (await closures(path)).filter((e) => e.action === "WON" || e.action.startsWith("DEAL_WIN_"));
  assert.deepEqual(approvalEvents.map((e) => e.action), [
    "WON",
    "DEAL_WIN_APPROVED",
    "DEAL_WIN_APPROVAL_REQUESTED",
    "DEAL_WIN_APPROVAL_REJECTED",
    "DEAL_WIN_APPROVAL_REQUESTED",
  ]);
  assert.equal(approvalEvents[0].changes.approvedBy, admin.name);
  assert.equal(approvalEvents[3].changes.reason, "Falta el descuento pactado");
  assert.deepEqual(
    (await api.prisma.quote.findMany({ where: { dealId: deal } })).map((q) => q.status).sort(),
    ["ACCEPTED", "REJECTED"],
  );
  await call(path + "/move", { method: "PATCH", body: { stageId: won } });
  assert.equal((await call(path + "/history")).body.length, 2);
  assert.equal(
    (await call(path, { method: "PATCH", body: { stageId: stage, ownerId: other.id } })).status,
    403,
  );
  assert.equal(
    (await asAdmin(path + "/move", { method: "PATCH", body: { stageId: stage } })).status,
    422,
  );
  const reopened = await asAdmin(path + "/move", {
    method: "PATCH",
    body: { stageId: stage, reason: "El cliente pidió ajustar la propuesta" },
  });
  assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
  assert.equal(reopened.body.status, "OPEN");
  assert.equal(reopened.body.closedAt, null);
  assert.equal(await api.prisma.quote.count({ where: { dealId: deal } }), 2);
  const history = (await call(path + "/history")).body;
  assert.equal(history.length, 3);
  assert.deepEqual(
    [history[0].fromStageId, history[0].toStageId, history[0].reason],
    [won, stage, "El cliente pidió ajustar la propuesta"],
  );
  assert.equal((await call(path, { method: "PATCH", body: { title: null } })).status, 400);
});
test("cierres: ganar con la propuesta aceptada, perder con motivo y reabrir solo ADMIN, con auditoría", async () => {
  const future = new Date(Date.now() + 3 * 864e5).toISOString();
  const path = "/deals/" + deal;
  const tooSoon = await call(path + "/win", { method: "POST", body: { closedAt: future, paymentConfirmed: true } });
  assert.equal(tooSoon.status, 422);
  assert.deepEqual(codes(tooSoon), ["CLOSED_AT"]);
  assert.equal((await call(path + "/win", { method: "POST", body: {} })).status, 400);
  assert.deepEqual(codes(await call(path + "/win", { method: "POST", body: { closedAt: today } })), ["PAYMENT_CONFIRMED"]);
  const wonDeal = await call(path + "/win", { method: "POST", body: { closedAt: today, paymentConfirmed: true } });
  assert.equal(wonDeal.status, 200, JSON.stringify(wonDeal.body));
  assert.equal(wonDeal.body.status, "WON");
  assert.equal(wonDeal.body.stage.id, won);
  const quote = wonDeal.body.quotes.find((item) => item.status === "ACCEPTED");
  assert.ok(quote);
  assert.deepEqual(
    [quote.status, quote.subtotal, quote.tax, quote.total, wonDeal.body.quotes.length],
    ["ACCEPTED", "110.5", "13.58", "124.08", 2],
  );
  assert.equal((await call(path + "/items", { method: "PUT", body: { items: [] } })).status, 409);
  // Un ganado es terminal: el VENDEDOR no puede tocarlo (403) y ni el ADMIN lo pierde sin reabrirlo (409).
  assert.equal(
    (await call(path + "/lose", { method: "POST", body: { lossReason: "NEGOTIATION" } })).status,
    403,
  );
  assert.equal(
    (await asAdmin(path + "/lose", { method: "POST", body: { lossReason: "NEGOTIATION" } })).status,
    409,
  );
  assert.equal((await call(path + "/reopen", { method: "POST", body: { reason: "Error" } })).status, 403);
  assert.equal((await asAdmin(path + "/reopen", { method: "POST", body: {} })).status, 400);
  const reopened = await asAdmin(path + "/reopen", { method: "POST", body: { reason: "Anuló la orden" } });
  assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
  assert.equal(reopened.body.status, "OPEN");
  assert.equal(reopened.body.stage.id, stage);
  assert.equal(reopened.body.quotes.length, 2);
  for (const body of [{}, { lossReason: "OTHER" }, { lossReason: "CARO" }]) {
    const rejected = await call(path + "/lose", { method: "POST", body });
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
  }
  const lost = await call(path + "/lose", {
    method: "POST",
    body: { lossReason: "OTHER", lossDetail: "Cerro el local" },
  });
  assert.equal(lost.status, 200);
  assert.deepEqual(
    [lost.body.status, lost.body.lossReason, lost.body.lossDetail, lost.body.stage.id],
    ["LOST", "OTHER", "Cerro el local", stage],
  );
  assert.ok(lost.body.closedAt);
  const board = (await call("/deals/board?pipelineId=" + pipeline)).body;
  assert.deepEqual([board.lost.count, board.metrics.open.count, board.metrics.lost.value], [1, 0, "110.50"]);
  assert.equal(board.stages.find((s) => s.id === stage).count, 0);
  const open = await asAdmin(path + "/reopen", { method: "POST", body: { reason: "Volvió a escribir" } });
  assert.deepEqual([open.body.status, open.body.lossReason], ["OPEN", null]);
  const events = await closures(path);
  assert.deepEqual(
    events.map((c) => c.action).slice(0, 4),
    ["REOPENED", "LOST", "REOPENED", "WON"],
  );
  assert.equal(events[0].changes.reason, "Volvió a escribir");
  // P6 (2026-11-13): abonos sobre el total con IVA de los productos (124.08); borrar es solo de ADMIN.
  const paid = await call(path + "/payments", { method: "POST", body: { amount: 100, paidAt: today, note: "Transferencia" } });
  assert.equal(paid.status, 201, JSON.stringify(paid.body));
  assert.deepEqual(paid.body.payments.map((p) => [p.amount, p.note, p.createdBy.id]), [["100", "Transferencia", user.id]]);
  assert.deepEqual(paid.body.balance, { due: "124.08", paid: "100.00", pending: "24.08" });
  assert.equal((await call(path + "/payments", { method: "POST", body: { amount: 24.09, paidAt: today } })).status, 422);
  const paymentPath = path + "/payments/" + paid.body.payments[0].id;
  assert.equal((await call(paymentPath, { method: "DELETE" })).status, 403);
  const removed = await asAdmin(paymentPath, { method: "DELETE" });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.deepEqual(removed.body.payments, []);
  assert.deepEqual((await closures(path)).slice(0, 2).map((c) => c.action), ["PAYMENT_DELETED", "PAYMENT_ADDED"]);
  const direct = await call("/deals", {
    method: "POST",
    body: { title: "Directo a ganado", value: 1, pipelineId: pipeline, stageId: won, companyId: company.id },
  });
  assert.equal(direct.status, 400);
});
test("CRM-105: aprobar v1 y aceptar v2 invalida la aprobación; cambiar productos también; ADMIN cierra sin quedar bloqueado", async () => {
  const created = await call("/deals", {
    method: "POST",
    body: { title: "Versiones", value: 0, pipelineId: pipeline, stageId: stage, contactId: contact.id, companyId: company.id },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const path = "/deals/" + created.body.id;
  const win = () => call(path + "/win", { method: "POST", body: { closedAt: today, paymentConfirmed: true } });
  const item = { description: "Vinos", quantity: 1, unitPrice: 100, taxRate: 15 };
  const save = (items) => call(path + "/items", { method: "PUT", body: { items } });
  const accept = async () => {
    const proposal = await call(path + "/quotes", { method: "POST", body: { requestKey: randomUUID(), validUntil: nextMonth } });
    const quote = proposal.body.quotes.find((q) => q.status === "SENT");
    const done = await call(path + "/quotes/" + quote.id + "/accept", {
      method: "POST",
      body: { acceptedAt: today, acceptanceNote: "Aprobada por correo" },
    });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    return quote.id;
  };
  const approve = (id) => asAdmin(path + "/quotes/" + id + "/approval/approve", { method: "POST", body: {} });
  const statusOf = async (id) => (await api.prisma.quote.findUnique({ where: { id } })).approvalStatus;
  await save([item]);
  await call(path, { method: "PATCH", body: { viable: true, viabilityNote: "Orden de compra" } });
  const v1 = await accept();
  assert.equal((await approve(v1)).status, 200);
  assert.equal((await approve(v1)).status, 409);
  const v2 = await accept();
  assert.deepEqual([await statusOf(v1), await statusOf(v2)], [null, "PENDING_APPROVAL"]);
  assert.equal((await win()).status, 409);
  assert.equal((await approve(v1)).status, 409);
  assert.equal((await approve(v2)).status, 200);
  // Guardar lo mismo no invalida; otro descuento sí, y además desactualiza la aceptada (422, CRM-19).
  await save([item]);
  assert.equal(await statusOf(v2), "APPROVED");
  const discounted = { ...item, discountRate: 10 };
  await save([discounted]);
  assert.equal(await statusOf(v2), null);
  assert.deepEqual(codes(await win()), ["ACCEPTANCE"]);
  // Otro producto con el mismo importe: la aceptada sigue vigente, pero ya sin aprobación.
  const v3 = await accept();
  assert.equal((await approve(v3)).status, 200);
  await save([{ ...discounted, description: "Vinos tintos" }]);
  assert.equal(await statusOf(v3), null);
  assert.equal((await win()).status, 409);
  assert.equal((await closures(path)).filter((e) => e.action === "DEAL_WIN_APPROVAL_INVALIDATED").length, 3);
  // Contingencia: el ADMIN cierra y su aprobación queda registrada en el mismo paso.
  const closed = await asAdmin(path + "/win", { method: "POST", body: { closedAt: today, paymentConfirmed: true } });
  assert.equal(closed.status, 200, JSON.stringify(closed.body));
  assert.deepEqual((await closures(path)).slice(0, 2).map((e) => e.action).sort(), ["DEAL_WIN_APPROVED", "WON"]);
  await api.prisma.deal.delete({ where: { id: created.body.id } });
  await api.prisma.auditLog.deleteMany({ where: { entityType: "Deal", entityId: created.body.id } });
});
test("CRM-105: un VENDEDOR no ve ni opera lo ajeno por la API; ADMIN sí", async () => {
  const path = "/deals/" + deal;
  const asOther = (route, options = {}) => api.call(route, { ...options, token: otherToken });
  const quote = await api.prisma.quote.findFirst({ where: { dealId: deal, status: "ACCEPTED" } });
  const call404 = async (route, method, body) =>
    assert.equal((await asOther(route, { method, body })).status, 404, method + " " + route);
  for (const route of ["", "/history", "/timeline", "/transition?to=" + won]) await call404(path + route, "GET");
  await call404("/quotes/" + quote.id, "GET");
  await call404("/quotes/" + quote.id + "/pdf", "GET");
  await call404(path, "PATCH", { title: "Robado" });
  await call404(path, "DELETE");
  await call404(path + "/items", "PUT", { items: [] });
  await call404(path + "/move", "PATCH", { stageId: won });
  await call404(path + "/win", "POST", { closedAt: today, paymentConfirmed: true });
  await call404(path + "/lose", "POST", { lossReason: "NEGOTIATION" });
  await call404(path + "/quotes/" + quote.id + "/approval", "POST");
  await call404(path + "/activities", "POST", { type: "CALL", subject: "Ajena" });
  await call404("/activities", "POST", { type: "CALL", subject: "Ajena", dealId: deal });
  const listed = async (read, route) => (await read(route)).body;
  assert.equal((await listed(asOther, "/deals?pipelineId=" + pipeline)).meta.total, 0);
  const board = await listed(asOther, "/deals/board?pipelineId=" + pipeline);
  assert.deepEqual([board.stages.flatMap((s) => s.deals), board.metrics.open.count], [[], 0]);
  assert.deepEqual((await listed(asOther, "/quotes?dealId=" + deal)).data, []);
  for (const route of ["/contacts/" + contact.id, "/companies/" + company.id])
    assert.deepEqual((await listed(asOther, route)).deals, [], route);
  assert.ok((await listed(asAdmin, "/companies/" + company.id)).deals.some((d) => d.id === deal));
  const own = await call(path + "/activities", { method: "POST", body: { type: "CALL", subject: "Solo mía" } });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  for (const [route, method, body] of [
    ["", "GET"],
    ["", "PATCH", { subject: "Robada", updatedAt: own.body.updatedAt }],
    ["/complete", "PATCH"],
    ["/cancel", "PATCH"],
    ["", "DELETE"],
  ])
    await call404("/activities/" + own.body.id + route, method, body);
  assert.ok(!(await listed(asOther, "/activities")).data.some((a) => a.id === own.body.id));
  assert.ok(!JSON.stringify(await listed(asOther, "/activities/history")).includes(own.body.id));
  assert.ok(JSON.stringify(await listed(asAdmin, "/activities/history")).includes(own.body.id));
  assert.equal((await asAdmin("/activities/" + own.body.id)).status, 200);
  assert.equal((await api.prisma.activity.findUnique({ where: { id: own.body.id } })).status, "PENDING");
  await api.prisma.activity.delete({ where: { id: own.body.id } });
});
test("perdido con seguimiento → rechazado por un vendedor → papelera; la propuesta guarda sus productos y eventos", async () => {
  const newDeal = async (title) => {
    const created = await call("/deals", {
      method: "POST",
      body: { title, value: 0, pipelineId: pipeline, stageId: stage, contactId: contact.id, companyId: company.id },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    return created.body.id;
  };
  const id = await newDeal("Vinos para eventos");
  const path = "/deals/" + id;
  await call(path + "/items", { method: "PUT", body: { items: [{ description: "Vinos", quantity: 2, unitPrice: 100, taxRate: 15 }] } });
  assert.equal((await call(path + "/quotes", { method: "POST", body: { requestKey: randomUUID(), validUntil: nextMonth } })).status, 201);
  await call(path + "/quotes", { method: "POST", body: { requestKey: randomUUID(), validUntil: nextMonth } });
  let detail = (await call(path)).body;
  const [live, old] = detail.quotes;
  assert.deepEqual([live.status, old.status], ["SENT", "SUPERSEDED"]);
  assert.deepEqual(live.items, [{ description: "Vinos", quantity: "2", unitPrice: "100", taxRate: 15, discountRate: 0, product: null }]);
  const events = await closures(path);
  assert.deepEqual(
    events.map((c) => [c.action, c.changes.quoteNumber]),
    // P3: guardar los productos deja también el cambio de valor (0 → 200) en el historial.
    [["QUOTE_SENT", live.number], ["QUOTE_SUPERSEDED", old.number], ["QUOTE_SENT", old.number], ["UPDATED", undefined]],
  );
  assert.deepEqual(events[3].changes.value, { from: "0.00", to: "200.00" });
  assert.equal(events[0].changes.total, "230.00");

  assert.equal((await call(path + "/lose", { method: "POST", body: { lossReason: "DO_NOT_CONTACT" } })).status, 400);
  // Como la web: el día del seguimiento sin hora, que el API guarda a las 00:00 de Ecuador (CRM-22).
  const followUp = { type: "CALL", subject: "Retomar en temporada", dueAt: nextMonth.slice(0, 10) };
  const lost = await call(path + "/lose", { method: "POST", body: { lossReason: "NEED_POSTPONED", followUp } });
  assert.equal(lost.status, 200, JSON.stringify(lost.body));
  assert.deepEqual([lost.body.status, lost.body.quotes[0].status], ["LOST", "SENT"]);
  const pending = (await activities(path)).find((a) => a.subject === followUp.subject);
  assert.deepEqual([pending.status, pending.dueAt], ["PENDING", followUp.dueAt + "T05:00:00.000Z"]);

  assert.equal((await call(path + "/reject", { method: "POST", body: { lossReason: "BUDGET" } })).status, 400);
  const rejected = await call(path + "/reject", { method: "POST", body: { lossReason: "DO_NOT_CONTACT" } });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  detail = rejected.body;
  assert.deepEqual(
    [detail.status, detail.lossReason, detail.quotes.map((q) => q.status), (await activities(path)).find((a) => a.subject === followUp.subject).status],
    ["REJECTED", "DO_NOT_CONTACT", ["REJECTED", "SUPERSEDED"], "CANCELLED"],
  );
  assert.deepEqual((await closures(path))[0].changes, {
    lossReason: "DO_NOT_CONTACT",
    lossDetail: null,
    from: "LOST",
    quotes: [live.number],
    cancelledActivities: 1,
  });
  assert.equal((await call(path + "/items", { method: "PUT", body: { items: [] } })).status, 409);
  assert.equal((await call(path + "/activities", { method: "POST", body: { type: "CALL", subject: "Insistir" } })).status, 409);
  assert.equal((await call(path + "/reopen", { method: "POST", body: { reason: "Volvió" } })).status, 403);

  const journey = (await call("/contacts/" + contact.id)).body.deals.find((d) => d.id === id);
  assert.deepEqual([journey.status, journey.lossReason], ["REJECTED", "DO_NOT_CONTACT"]);
  assert.equal(journey.stageHistory[0].toStage.name, journey.stage.name);
  // P13: la ficha del contacto trae los productos de cada negocio.
  assert.deepEqual(journey.items, [{ description: "Vinos", quantity: "2" }]);

  // Un abierto también se rechaza y un ADMIN lo reabre en su etapa.
  const second = await newDeal("Riesgo de mora");
  const direct = await call("/deals/" + second + "/reject", { method: "POST", body: { lossReason: "COMMERCIAL_RISK" } });
  assert.equal((await closures("/deals/" + second))[0].changes.from, "OPEN");
  const reopened = await asAdmin("/deals/" + second + "/reopen", { method: "POST", body: { reason: "Pagó la deuda" } });
  assert.deepEqual([reopened.body.status, reopened.body.stage.id, reopened.body.lossReason], ["OPEN", stage, null]);
  await call("/deals/" + second + "/reject", { method: "POST", body: { lossReason: "COMMERCIAL_RISK" } });

  const board = (await call("/deals/board?pipelineId=" + pipeline)).body;
  assert.ok(!board.stages.flatMap((s) => s.deals).some((d) => [id, second].includes(d.id)));
  assert.equal(board.metrics.rejected.count, 2);
  const trash = await call("/deals?status=REJECTED&pipelineId=" + pipeline);
  assert.deepEqual(trash.body.data.map((d) => d.id).sort(), [id, second].sort());

  const remove = (ids) => call("/deals/rejected/delete", { method: "POST", body: { ids } });
  assert.equal((await remove([id, second, deal])).status, 409);
  assert.equal(await api.prisma.deal.count({ where: { id: { in: [id, second] } } }), 2);
  const removed = await remove([id, second]);
  assert.deepEqual([removed.status, removed.body], [200, { deleted: 2 }]);
  assert.equal((await call(path)).status, 404);
  const trail = { entityType: "Deal", entityId: { in: [id, second] }, action: "DELETED" };
  assert.equal(await api.prisma.auditLog.count({ where: trail }), 2);
  // CRM-25: el borrado sigue en la línea de tiempo del contacto, sin enlace; su responsable (VENDEDOR) también lo ve.
  for (const read of [call, asAdmin]) {
    const gone = (await read("/contacts/" + contact.id + "/timeline?limit=50")).body.data.filter(
      (e) => e.event?.action === "DELETED" && ["Vinos para eventos", "Riesgo de mora"].includes(e.event.changes.title),
    );
    assert.deepEqual(gone.map((e) => [e.deal, e.event.changes.ownerId]), [[null, user.id], [null, user.id]]);
  }
  await api.prisma.auditLog.deleteMany({ where: { entityType: "Deal", entityId: { in: [id, second] } } });
});
test("recorrido con requisitos: Contactado → Negociación → Propuesta con datos reales, saltos y retrocesos", async () => {
  const created = await call("/pipelines", { method: "POST", body: { name: "Pipeline Requisitos" } });
  assert.equal(created.status, 201);
  const flow = created.body.id;
  pipelines.push(flow);
  const stageBody = (name, position, probability, requirements) => ({
    method: "POST",
    body: { name, position, probability, requirements },
  });
  const negotiationRules = ["CONTACT", "OWNER", "INTERACTION", "NEED", "NEXT_ACTIVITY"];
  assert.equal(
    (await call("/pipelines/" + flow + "/stages", stageBody("Negociación", 1, 45, negotiationRules))).status,
    403,
  );
  const contacted = (await asAdmin("/pipelines/" + flow + "/stages", stageBody("Contactado", 0, 15, []))).body.id;
  const negotiation = (await asAdmin("/pipelines/" + flow + "/stages", stageBody("Negociación", 1, 45, negotiationRules))).body.id;
  const proposalStage = (
    await asAdmin(
      "/pipelines/" + flow + "/stages",
      stageBody("Propuesta", 2, 70, ["SOLUTION", "BUDGET", "PROPOSAL_SENT", "EXPECTED_CLOSE"]),
    )
  ).body.id;
  assert.equal(
    (await call("/stages/" + negotiation, { method: "PATCH", body: { name: "Negociación", requirements: [...negotiationRules].reverse() } })).status,
    200,
  );
  const fresh = await call("/deals", {
    method: "POST",
    body: { title: "Tienda en línea", value: 0, pipelineId: flow, stageId: contacted, companyId: company.id },
  });
  assert.equal(fresh.status, 201, JSON.stringify(fresh.body));
  const id = fresh.body.id;
  const path = "/deals/" + id;
  const preview = await call(path + "/transition?to=" + negotiation);
  assert.deepEqual(codes(preview), ["CONTACT", "INTERACTION", "NEED", "NEXT_ACTIVITY"]);
  const blocked = await call(path + "/move", { method: "PATCH", body: { stageId: negotiation, fromStageId: contacted } });
  assert.equal(blocked.status, 422);
  assert.deepEqual(codes(blocked), ["CONTACT", "INTERACTION", "NEED", "NEXT_ACTIVITY"]);
  assert.equal(await api.prisma.dealStageHistory.count({ where: { dealId: id } }), 1);
  assert.equal((await call(path, { method: "PATCH", body: { contactId: contact.id, need: "Vender en línea" } })).status, 200);
  const interaction = await call(path + "/activities", {
    method: "POST",
    body: { type: "CALL", subject: "Primera llamada", completedAt: today },
  });
  assert.equal(interaction.body.status, "COMPLETED");
  await call(path + "/activities", { method: "POST", body: { type: "MEETING", subject: "Demo", dueAt: nextMonth } });
  const advanced = await call(path + "/move", { method: "PATCH", body: { stageId: negotiation, fromStageId: contacted } });
  assert.equal(advanced.status, 200, JSON.stringify(advanced.body));
  assert.deepEqual(codes(await call(path + "/move", { method: "PATCH", body: { stageId: proposalStage } })), [
    "SOLUTION",
    "BUDGET",
    "EXPECTED_CLOSE",
    "PROPOSAL_SENT",
  ]);
  await call(path, {
    method: "PATCH",
    body: { solution: "Plan anual", budgetNote: "Lo aprueba el directorio", expectedClose: nextMonth, decisionMaker: "Gerente" },
  });
  await call(path + "/items", {
    method: "PUT",
    body: { items: [{ description: "Plan anual", quantity: 1, unitPrice: 1000, taxRate: 15 }] },
  });
  await call(path + "/quotes", { method: "POST", body: { requestKey: randomUUID(), validUntil: nextMonth } });
  assert.equal((await call(path + "/move", { method: "PATCH", body: { stageId: proposalStage } })).status, 200);
  assert.deepEqual(codes(await call(path + "/move", { method: "PATCH", body: { stageId: contacted } })), ["REASON"]);
  const back = await call(path + "/move", {
    method: "PATCH",
    body: { stageId: contacted, reason: "Esperar el presupuesto", fromStageId: proposalStage },
  });
  assert.equal(back.status, 200);
  assert.deepEqual(
    [back.body.need, back.body.solution, back.body.quotes[0].status],
    ["Vender en línea", "Plan anual", "SENT"],
  );
  const jump = await call(path + "/move", { method: "PATCH", body: { stageId: proposalStage, fromStageId: contacted } });
  assert.equal(jump.status, 200, JSON.stringify(jump.body));
  const latest = await api.prisma.dealStageHistory.findFirst({ where: { dealId: id }, orderBy: { changedAt: "desc" } });
  assert.deepEqual([latest.fromStageId, latest.toStageId], [contacted, proposalStage]);
  const race = await Promise.all(
    [1, 2].map(() =>
      call(path + "/move", {
        method: "PATCH",
        body: { stageId: negotiation, fromStageId: proposalStage, reason: "Revisar la oferta" },
      }),
    ),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  const iva = await call(path + "/items", {
    method: "PUT",
    body: { items: [{ description: "Plan anual", quantity: 1, unitPrice: 1000, taxRate: 12 }] },
  });
  assert.equal(iva.status, 200);
  assert.deepEqual(
    [iva.body.items[0].taxRate, iva.body.quotes[0].status],
    [12, "SUPERSEDED"],
  );
  const page = await call("/deals/board?pipelineId=" + flow + "&column=" + negotiation + "&page=1");
  assert.deepEqual(page.body.deals.map((d) => d.id), [id]);
});
test("CRM-20: registra y completa actividades del negocio una sola vez", async () => {
  const path = "/deals/" + deal + "/activities";
  assert.equal(
    (await call(path, { method: "POST", body: { type: "FAX", subject: "x" } })).status,
    400,
  );
  const created = await call(path, {
    method: "POST",
    body: { type: "CALL", subject: "Llamar al cliente", dueAt: "2026-10-12T00:00:00.000Z" },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.companyId, company.id);
  assert.equal(created.body.assignee.id, user.id);
  const done = await call(path + "/" + created.body.id + "/complete", { method: "PATCH" });
  assert.equal(done.status, 200);
  assert.equal(done.body.status, "COMPLETED");
  assert.equal(
    (await call(path + "/" + created.body.id + "/complete", { method: "PATCH" })).status,
    409,
  );
  const detail = await call("/deals/" + deal);
  for (const key of ["activities", "stageHistory", "closures"]) assert.equal(detail.body[key], undefined, key);
  const [logged] = (await timeline("/deals/" + deal)).filter((e) => e.kind === "ACTIVITY");
  assert.deepEqual([logged.activity.subject, logged.author.id], ["Llamar al cliente", user.id]);
});
test("lectura, paginacion, metricas decimales y conflictos de borrado", async () => {
  const list = await call("/deals?pipelineId=" + pipeline + "&limit=1");
  assert.equal(list.status, 200);
  assert.equal(list.body.meta.total, 1);
  const single = await call("/deals/" + deal);
  assert.equal(single.body.company.id, company.id);
  const board = await call("/deals/board?pipelineId=" + pipeline);
  assert.equal(board.status, 200);
  assert.equal(board.body.stages.find((s) => s.id === stage).value, "110.50");
  assert.deepEqual(board.body.metrics.open, { count: 1, value: "110.50" });
  assert.equal(
    (await call("/stages/" + won, { method: "DELETE" })).status,
    409,
  );
  assert.equal(
    (await call("/pipelines/" + pipeline, { method: "DELETE" })).status,
    409,
  );
});
test("eliminar negocio libera su historial y permite eliminar el pipeline vacio", async () => {
  assert.equal(
    (await call("/deals/" + deal, { method: "DELETE" })).status,
    200,
  );
  assert.equal(
    await api.prisma.dealStageHistory.count({ where: { dealId: deal } }),
    0,
  );
  assert.equal((await call("/deals/" + deal)).status, 404);
  assert.equal(
    (await call("/stages/" + won, { method: "DELETE" })).status,
    200,
  );
  assert.equal(
    (await call("/pipelines/" + pipeline, { method: "DELETE" })).status,
    200,
  );
});
