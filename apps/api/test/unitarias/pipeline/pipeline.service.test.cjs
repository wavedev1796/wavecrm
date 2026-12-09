const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} = require("@nestjs/common");
const { Prisma } = require("@wave/database");
const {
  PipelineService,
} = require("../../../dist/modules/pipeline/pipeline.service.js");

const item = (quantity, unitPrice, taxRate) => ({ quantity, unitPrice, taxRate });
const vendedor = { id: "user-1", role: "VENDEDOR" };
const admin = { id: "admin-1", role: "ADMIN" };
const day = (iso) => new Date(iso + "T00:00:00.000Z");
// CRM-22: así llega del DTO un día de actividad, a las 00:00 de Ecuador.
const ecDay = (iso) => new Date(iso + "T00:00:00-05:00");
const todayEc = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());

/**
 * Prisma en memoria con lo que lee y escribe el servicio. `$transaction` copia el estado y lo
 * restaura si la operación falla, como el ROLLBACK de la base.
 */
function mockPrisma({
  items = [item(1, 100, 15)],
  status = "OPEN",
  stageId = "stage-a",
  quotes = [],
  activities = [],
  handoff = null,
  handoffMessages = [],
  deal: overrides = {},
} = {}) {
  const pipeline = { id: "pipe-1", name: "Ventas", isDefault: true };
  const stages = {
    "stage-a": { id: "stage-a", pipelineId: "pipe-1", name: "Contactado", probability: 10, position: 1, requirements: [] },
    "stage-n": { id: "stage-n", pipelineId: "pipe-1", name: "Negociación", probability: 50, position: 2, requirements: ["NEED", "NEXT_ACTIVITY"] },
    "stage-g": { id: "stage-g", pipelineId: "pipe-1", name: "Ganado", probability: 100, position: 3, requirements: [] },
  };
  const deal = {
    id: "deal-1",
    title: "Contrato",
    value: 100,
    status,
    pipelineId: "pipe-1",
    stageId,
    contactId: "contact-1",
    companyId: "company-1",
    ownerId: "user-1",
    need: null,
    solution: null,
    budget: null,
    budgetNote: null,
    expectedClose: null,
    closedAt: null,
    lossReason: null,
    lossDetail: null,
    // P4: viable con evidencia por defecto, para que ganar solo pida lo que prueba cada caso.
    viable: true,
    viabilityNote: "Orden de compra firmada",
    ...overrides,
  };
  const state = {
    deal,
    history: [],
    audit: [],
    quotes: quotes.map((q, index) => ({ id: "q" + index, dealId: "deal-1", createdAt: new Date(index), approvalStatus: null, ...q })),
    items: [...items],
    products: [],
    activities: [...activities],
    payments: [],
  };
  const quoteMatches = (q, where = {}) =>
    (!where.id || (where.id.in ? where.id.in.includes(q.id) : q.id === where.id)) &&
    (!where.dealId || q.dealId === where.dealId) &&
    (!where.status || (where.status.in ? where.status.in.includes(q.status) : q.status === where.status)) &&
    (!where.approvalStatus || where.approvalStatus.in.includes(q.approvalStatus)) &&
    (!where.number || q.number.startsWith(where.number.startsWith));
  const live = () => state.quotes.filter((q) => q.dealId === "deal-1" && q.status !== "SUPERSEDED");
  const full = () => ({
    ...state.deal,
    stage: stages[state.deal.stageId],
    items: state.items,
    quotes: live().sort((a, b) => b.createdAt - a.createdAt).slice(0, 1),
    payments: state.payments,
    _count: { items: state.items.length },
  });
  const byPipeline = (where) => {
    const ids = where.pipelineId?.in ?? [where.pipelineId];
    return Object.values(stages).filter((s) => ids.includes(s.pipelineId));
  };
  const matching = (where, orderBy) =>
    byPipeline(where)
      .filter(
        (s) =>
          where.probability === undefined ||
          (typeof where.probability === "object" ? s.probability < where.probability.lt : s.probability === where.probability),
      )
      .sort((a, b) => (orderBy?.position === "desc" ? b.position - a.position : a.position - b.position));
  const prisma = {
    pipeline: { findFirst: async () => pipeline, findUnique: async () => pipeline },
    stage: {
      create: async ({ data }) => data,
      update: async ({ where, data }) => Object.assign(stages[where.id], data),
      findMany: async ({ where }) => matching(where),
      findUnique: async ({ where }) => stages[where.id] ?? null,
      findFirst: async ({ where, orderBy }) => matching(where, orderBy)[0] ?? null,
    },
    user: {
      findFirst: async () => ({ id: "user-1" }),
      findMany: async () => [{ name: "Admin Uno", email: "admin@example.com" }],
      findUnique: async () => ({ id: "user-1", name: "Vendedor Uno", email: "vendedor@example.com" }),
    },
    deal: {
      findMany: async () => [full()],
      findUnique: async ({ where }) => (where.id === "deal-1" ? full() : null),
      // Con el alcance de ownerScope: un VENDEDOR solo encuentra lo suyo.
      count: async () => 0,
      findFirst: async ({ where }) =>
        where.id === "deal-1" && (!where.ownerId || where.ownerId === state.deal.ownerId) ? full() : null,
      findUniqueOrThrow: async () => ({ ...full(), company: { id: "company-1", name: "Acme" }, contact: { id: "contact-1", firstName: "Ana", lastName: "Paz" }, owner: { id: "user-1", name: "Vendedor Uno" }, pipeline: { id: "pipe-1", name: "Ventas" } }),
      create: async ({ data }) => ({ id: "deal-2", ...data }),
      update: async ({ data }) => Object.assign(state.deal, data),
      delete: async () => state.deal,
      deleteMany: async ({ where }) => {
        state.deleted = where;
      },
    },
    billingHandoff: {
      findMany: async ({ where }) =>
        handoff && where.status.in.includes(handoff) && where.quote.dealId === "deal-1" ? [{ status: handoff, messages: handoffMessages }] : [],
    },
    dealItem: {
      findMany: async () => state.items,
      deleteMany: async () => {
        state.items = [];
      },
      createMany: async ({ data }) => {
        state.items = data;
      },
    },
    product: {
      findUnique: async ({ where }) => state.products.find((product) => product.id === where.id) ?? null,
      create: async ({ data }) => {
        const product = { id: `product-${state.products.length + 1}`, isActive: true, ...data };
        state.products.push(product);
        return product;
      },
      update: async ({ where, data }) => Object.assign(state.products.find((product) => product.id === where.id), data),
    },
    quote: {
      findFirst: async ({ where }) => state.quotes.filter((q) => quoteMatches(q, where)).at(-1) ?? null,
      findUnique: async ({ where }) => {
        if (!where.id) return state.quotes.find((q) => q.requestKey === where.requestKey) ?? null;
        const found = state.quotes.find((q) => q.id === where.id);
        return found ? { ...found, deal: { title: state.deal.title } } : null;
      },
      findMany: async ({ where }) => state.quotes.filter((q) => quoteMatches(q, where)),
      aggregate: async ({ where }) => ({ _max: { version: Math.max(0, ...state.quotes.filter((q) => q.dealId === where.dealId).map((q) => q.version ?? 0)) } }),
      create: async ({ data }) => {
        state.quotes.push({ id: "q" + state.quotes.length, createdAt: new Date(state.quotes.length), ...data });
        return data;
      },
      update: async ({ where, data }) => Object.assign(state.quotes.find((q) => q.id === where.id), data),
      updateMany: async ({ where, data }) => {
        const hits = state.quotes.filter((q) => quoteMatches(q, where));
        for (const q of hits) Object.assign(q, data);
        return { count: hits.length };
      },
    },
    dealStageHistory: {
      create: async ({ data }) => {
        state.history.push(data);
        return data;
      },
      findFirst: async () => null,
    },
    dealPayment: {
      create: async ({ data }) => {
        const payment = { id: "pay-" + state.payments.length, createdAt: new Date(), ...data };
        state.payments.push(payment);
        return payment;
      },
      findFirst: async ({ where }) => state.payments.find((p) => p.id === where.id && p.dealId === where.dealId) ?? null,
      delete: async ({ where }) => {
        state.payments = state.payments.filter((p) => p.id !== where.id);
      },
    },
    auditLog: {
      create: async ({ data }) => {
        state.audit.push(data);
        return data;
      },
      createMany: async ({ data }) => {
        state.audit.push(...data);
      },
      findMany: async () => state.audit,
    },
    activity: {
      create: async ({ data }) => {
        state.activities.push(data);
        return data;
      },
      updateMany: async ({ where, data }) => {
        const hits = state.activities.filter((a) => a.status === where.status);
        for (const a of hits) Object.assign(a, data);
        return { count: hits.length };
      },
      findFirst: async () => null,
      count: async ({ where }) =>
        state.activities.filter(
          (a) =>
            a.status === where.status &&
            (!where.type || where.type.in.includes(a.type)) &&
            (!where.dueAt || (a.dueAt && a.dueAt >= where.dueAt.gte)),
        ).length,
    },
  };
  prisma.$transaction = async (fn) => {
    const snapshot = {
      deal: { ...state.deal },
      history: structuredClone(state.history),
      audit: structuredClone(state.audit),
      quotes: state.quotes.map((quote) => ({ ...quote })),
      items: state.items.map((entry) => ({ ...entry })),
      products: state.products.map((product) => ({ ...product })),
      activities: state.activities.map((activity) => ({ ...activity })),
      payments: state.payments.map((payment) => ({ ...payment })),
    };
    try {
      return await fn(prisma);
    } catch (error) {
      Object.assign(state.deal, snapshot.deal);
      for (const key of ["history", "audit", "quotes", "items", "activities", "products", "payments"]) state[key] = snapshot[key];
      throw error;
    }
  };
  return { prisma, state };
}
const service = (prisma) => new PipelineService(prisma);
const codesOf = async (promise) => {
  const error = await promise.then(
    () => assert.fail("debía rechazar"),
    (e) => e,
  );
  assert.ok(error instanceof UnprocessableEntityException, String(error));
  return error.getResponse().errors.map((p) => p.code);
};
const ready = {
  need: "Tienda en línea",
  activities: [{ status: "PENDING", type: "CALL", dueAt: day("2999-01-01") }],
};

test("avanzar con los requisitos cumplidos guarda etapa anterior, destino y usuario", async () => {
  const { prisma, state } = mockPrisma({ deal: { need: ready.need }, activities: ready.activities });
  const result = await service(prisma).transition("deal-1", "stage-n", { fromStageId: "stage-a" }, vendedor);
  assert.equal(result.stageId, "stage-n");
  assert.deepEqual(state.history, [
    { dealId: "deal-1", fromStageId: "stage-a", toStageId: "stage-n", changedById: "user-1", reason: null },
  ]);
});

test("avanzar sin requisitos responde 422 con los códigos y no escribe nada", async () => {
  const { prisma, state } = mockPrisma();
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "stage-n", {}, vendedor)), [
    "NEED",
    "NEXT_ACTIVITY",
  ]);
  assert.equal(state.deal.stageId, "stage-a");
  assert.equal(state.history.length, 0);
});

test("CRM-22: la próxima actividad cuenta desde las 00:00 de Ecuador, no de UTC", async () => {
  const startOfToday = new Date(`${todayEc}T00:00:00-05:00`);
  // Ayer a las 22:00 en Ecuador ya es hoy en UTC: antes contaba como próxima.
  const yesterdayLate = new Date(startOfToday.getTime() - 2 * 60 * 60 * 1000);
  const late = mockPrisma({ deal: { need: ready.need }, activities: [{ status: "PENDING", type: "CALL", dueAt: yesterdayLate }] });
  assert.deepEqual(await codesOf(service(late.prisma).transition("deal-1", "stage-n", {}, vendedor)), ["NEXT_ACTIVITY"]);
  const today = mockPrisma({ deal: { need: ready.need }, activities: [{ status: "PENDING", type: "CALL", dueAt: startOfToday }] });
  const moved = await service(today.prisma).transition("deal-1", "stage-n", { fromStageId: "stage-a" }, vendedor);
  assert.equal(moved.stageId, "stage-n");
});

test("retroceder exige motivo y lo guarda en el historial sin borrar datos", async () => {
  const { prisma, state } = mockPrisma({ stageId: "stage-n", deal: { need: ready.need } });
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "stage-a", {}, vendedor)), ["REASON"]);
  await service(prisma).transition("deal-1", "stage-a", { reason: "El cliente pausó la compra" }, vendedor);
  assert.equal(state.deal.stageId, "stage-a");
  assert.equal(state.deal.need, "Tienda en línea");
  assert.equal(state.history[0].reason, "El cliente pausó la compra");
});

test("una etapa vista desactualizada responde 409", async () => {
  const { prisma, state } = mockPrisma({ stageId: "stage-n" });
  await assert.rejects(
    service(prisma).transition("deal-1", "stage-a", { fromStageId: "stage-a", reason: "Volver" }, vendedor),
    ConflictException,
  );
  assert.equal(state.history.length, 0);
});

test("dos cambios simultáneos: la transacción serializable que pierde responde 409", async () => {
  const { prisma } = mockPrisma();
  prisma.$transaction = async () => {
    throw new Prisma.PrismaClientKnownRequestError("conflicto", { code: "P2034", clientVersion: "6" });
  };
  await assert.rejects(service(prisma).transition("deal-1", "stage-n", {}, vendedor), ConflictException);
});

test("si falla el historial, el negocio no cambia de etapa", async () => {
  const { prisma, state } = mockPrisma({ deal: { need: ready.need }, activities: ready.activities });
  prisma.dealStageHistory.create = async () => {
    throw new Error("disco lleno");
  };
  await assert.rejects(service(prisma).transition("deal-1", "stage-n", {}, vendedor), /disco lleno/);
  assert.equal(state.deal.stageId, "stage-a");
});

test("ganar exige la propuesta aceptada y no crea otra cotización", async () => {
  const { prisma, state } = mockPrisma({ stageId: "stage-n", deal: { need: ready.need }, quotes: [{ number: "COT-000007", status: "SENT", total: "115.00" }] });
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "WON", { closedAt: day("2026-10-01"), paymentConfirmed: true }, vendedor)), ["ACCEPTANCE"]);
  state.quotes[0].status = "ACCEPTED";
  Object.assign(state.quotes[0], { approvalStatus: "APPROVED", approvedAt: day("2026-09-30"), approvedBy: { name: "Admin Uno" } });
  await service(prisma).transition("deal-1", "WON", { closedAt: day("2026-10-01"), paymentConfirmed: true }, vendedor);
  assert.equal(state.quotes.length, 1);
  assert.equal(state.deal.status, "WON");
  assert.equal(state.deal.stageId, "stage-g");
  assert.equal(state.deal.closedAt.toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(state.history[0].toStageId, "stage-g");
  assert.equal(state.audit[0].action, "WON");
  assert.equal(state.audit[0].changes.quoteNumber, "COT-000007");
  assert.equal(state.audit[0].changes.paymentConfirmed, true);
  // CRM-105: el cierre dice quién lo aprobó y cuándo.
  assert.deepEqual([state.audit[0].changes.approvedBy, state.audit[0].changes.approvedAt], ["Admin Uno", "2026-09-30T00:00:00.000Z"]);
});

test("arrastrar a la etapa de 100 % es ganar con las mismas reglas", async () => {
  const { prisma } = mockPrisma({ stageId: "stage-n", deal: { need: ready.need }, quotes: [{ number: "COT-000001", status: "ACCEPTED", total: "115.00", approvalStatus: "APPROVED" }] });
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "stage-g", {}, vendedor)), ["CLOSED_AT", "PAYMENT_CONFIRMED"]);
  const result = await service(prisma).transition("deal-1", "stage-g", { closedAt: day("2026-10-01"), paymentConfirmed: true }, vendedor);
  assert.equal(result.status, "WON");
});

test("perder guarda motivo y fecha sin mover la etapa; solo desde abierto", async () => {
  const { prisma, state } = mockPrisma();
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "LOST", {}, vendedor)), ["LOSS_REASON"]);
  await service(prisma).transition("deal-1", "LOST", { lossReason: "NEGOTIATION" }, vendedor);
  assert.equal(state.deal.status, "LOST");
  assert.equal(state.deal.lossReason, "NEGOTIATION");
  assert.equal(state.deal.lossDetail, null);
  assert.equal(state.deal.stageId, "stage-a");
  assert.ok(state.deal.closedAt instanceof Date);
  assert.equal(state.audit[0].action, "LOST");
  await assert.rejects(service(prisma).transition("deal-1", "LOST", { lossReason: "NEGOTIATION" }, admin), ConflictException);
});

test("perder con seguimiento lo agenda con contacto y empresa y conserva la propuesta", async () => {
  const { prisma, state } = mockPrisma({ quotes: [{ number: "COT-000002", status: "SENT", total: "115.00" }] });
  const followUp = { type: "CALL", subject: "Retomar", dueAt: ecDay("2999-01-18") };
  await assert.rejects(
    service(prisma).transition("deal-1", "LOST", { lossReason: "NEED_POSTPONED", followUp: { ...followUp, dueAt: day("2000-01-01") } }, vendedor),
    BadRequestException,
  );
  assert.equal(state.deal.status, "OPEN");
  await service(prisma).transition("deal-1", "LOST", { lossReason: "NEED_POSTPONED", followUp }, vendedor);
  assert.deepEqual(state.activities.at(-1), { ...followUp, dealId: "deal-1", contactId: "contact-1", companyId: "company-1", assigneeId: "user-1", createdById: "user-1" });
  assert.equal(state.quotes[0].status, "SENT");
  assert.equal(state.audit[0].changes.followUpAt, "2999-01-18T00:00:00.000Z");
});

test("rechazar invalida el proceso: propuesta Rechazada, pendientes Canceladas y auditoría", async () => {
  const { prisma, state } = mockPrisma({
    quotes: [{ number: "COT-000003", status: "SENT", total: "115.00" }, { number: "COT-000002", status: "SUPERSEDED", total: "90.00" }],
    activities: [{ status: "PENDING", type: "CALL" }, { status: "DONE", type: "MEETING" }],
  });
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "REJECTED", {}, vendedor)), ["REJECTION_REASON"]);
  await service(prisma).transition("deal-1", "REJECTED", { lossReason: "COMMERCIAL_RISK", lossDetail: "Mora" }, vendedor);
  assert.deepEqual([state.deal.status, state.deal.lossReason, state.deal.lossDetail, state.deal.stageId], ["REJECTED", "COMMERCIAL_RISK", "Mora", "stage-a"]);
  assert.ok(state.deal.closedAt instanceof Date);
  assert.deepEqual(state.quotes.map((q) => q.status), ["REJECTED", "SUPERSEDED"]);
  assert.deepEqual(state.activities.map((a) => a.status), ["CANCELLED", "DONE"]);
  assert.deepEqual(state.audit[0], {
    action: "REJECTED",
    entityType: "Deal",
    entityId: "deal-1",
    changes: { lossReason: "COMMERCIAL_RISK", lossDetail: "Mora", from: "OPEN", quotes: ["COT-000003"], cancelledActivities: 1 },
    userId: "user-1",
  });
  await assert.rejects(service(prisma).transition("deal-1", "REJECTED", { lossReason: "OTHER" }, admin), ConflictException);
});

test("un VENDEDOR rechaza un perdido; un ganado se reabre antes de rechazarlo", async () => {
  const lost = mockPrisma({ status: "LOST" });
  await service(lost.prisma).transition("deal-1", "REJECTED", { lossReason: "DO_NOT_CONTACT" }, vendedor);
  assert.equal(lost.state.deal.status, "REJECTED");
  assert.equal(lost.state.audit[0].changes.from, "LOST");
  await assert.rejects(service(mockPrisma({ status: "WON" }).prisma).transition("deal-1", "REJECTED", { lossReason: "OTHER" }, admin), ConflictException);
  await assert.rejects(service(mockPrisma({ status: "WON" }).prisma).transition("deal-1", "REJECTED", { lossReason: "OTHER" }, vendedor), ForbiddenException);
});

test("un rechazado no cambia productos ni registra actividades hasta reabrirlo", async () => {
  const { prisma } = mockPrisma({ status: "REJECTED" });
  await assert.rejects(service(prisma).saveItems("deal-1", [], admin), ConflictException);
  await assert.rejects(service(prisma).createActivity("deal-1", { type: "CALL", subject: "Llamar" }, admin), ConflictException);
  await assert.rejects(service(prisma).transition("deal-1", "REOPEN", { reason: "Volvió" }, vendedor), ForbiddenException);
});

test("la papelera borra solo rechazados y deja una fila DELETED por cada uno", async () => {
  const { prisma, state } = mockPrisma();
  const row = (id) => ({ id, title: "N " + id, value: new Prisma.Decimal(50), lossReason: "OTHER", lossDetail: "x", contactId: "contact-1", companyId: null, ownerId: "user-1" });
  prisma.deal.findMany = async ({ where }) => {
    assert.deepEqual(where, { id: { in: ["d1", "d2"] }, status: "REJECTED", ownerId: "user-1" });
    return [row("d1"), row("d2")];
  };
  assert.deepEqual(await service(prisma).deleteRejected(["d1", "d2"], vendedor), { deleted: 2 });
  assert.deepEqual(state.deleted, { id: { in: ["d1", "d2"] }, status: "REJECTED" });
  assert.deepEqual(state.audit[1], {
    action: "DELETED",
    entityType: "Deal",
    entityId: "d2",
    userId: "user-1",
    changes: { title: "N d2", lossReason: "OTHER", lossDetail: "x", contactId: "contact-1", companyId: null, ownerId: "user-1", value: "50.00" },
  });
  prisma.deal.findMany = async () => [row("d1")];
  state.deleted = undefined;
  // Ambos son suyos, pero uno ya no está rechazado.
  prisma.deal.count = async () => 2;
  await assert.rejects(service(prisma).deleteRejected(["d1", "d2"], vendedor), ConflictException);
  // Con uno ajeno (o inexistente) un VENDEDOR recibe 404; un ADMIN, el aviso de la papelera.
  prisma.deal.count = async () => 1;
  await assert.rejects(service(prisma).deleteRejected(["d1", "d2"], vendedor), NotFoundException);
  await assert.rejects(service(prisma).deleteRejected(["d1", "d2"], admin), ConflictException);
  assert.equal(state.deleted, undefined);
});

test("una transacción que pasa del tiempo límite responde 503 sin guardar", async () => {
  const { prisma } = mockPrisma();
  prisma.$transaction = async () => {
    throw new Prisma.PrismaClientKnownRequestError("Transaction already closed", { code: "P2028", clientVersion: "6" });
  };
  await assert.rejects(service(prisma).transition("deal-1", "LOST", { lossReason: "OTHER" }, vendedor), (error) => {
    assert.equal(error.getStatus(), 503);
    assert.match(error.message, /no se guardó nada/);
    return true;
  });
});

test("un VENDEDOR no reabre, mueve, edita, borra ni cambia productos de un negocio cerrado", async () => {
  const { prisma, state } = mockPrisma({ status: "WON", stageId: "stage-g" });
  const s = service(prisma);
  await assert.rejects(s.transition("deal-1", "REOPEN", { reason: "Error" }, vendedor), ForbiddenException);
  await assert.rejects(s.previewTransition("deal-1", "REOPEN", vendedor), ForbiddenException);
  await assert.rejects(s.transition("deal-1", "stage-a", { reason: "Error" }, vendedor), ForbiddenException);
  await assert.rejects(s.updateDeal("deal-1", { title: "Otro" }, vendedor), ForbiddenException);
  await assert.rejects(s.deleteDeal("deal-1", vendedor), ForbiddenException);
  const lost = mockPrisma({ status: "LOST" });
  await assert.rejects(service(lost.prisma).saveItems("deal-1", [], vendedor), ForbiddenException);
  assert.equal(state.deal.status, "WON");
});

test("un ADMIN reabre un ganado con motivo, vuelve a su etapa y conserva la cotización", async () => {
  const { prisma, state } = mockPrisma({ status: "WON", stageId: "stage-g", quotes: [{ number: "COT-000001", status: "ACCEPTED", total: "115.00" }] });
  assert.deepEqual(await codesOf(service(prisma).transition("deal-1", "REOPEN", {}, admin)), ["REASON"]);
  await service(prisma).transition("deal-1", "REOPEN", { reason: "El cliente anuló la orden" }, admin);
  assert.equal(state.deal.status, "OPEN");
  assert.equal(state.deal.closedAt, null);
  assert.equal(state.deal.stageId, "stage-n"); // última etapa abierta: el mock no tiene historial de origen
  assert.equal(state.quotes.length, 1);
  assert.deepEqual(state.audit[0], {
    action: "REOPENED",
    entityType: "Deal",
    entityId: "deal-1",
    changes: { from: "WON", reason: "El cliente anuló la orden" },
    userId: "admin-1",
  });
  assert.equal(state.history[0].reason, "El cliente anuló la orden");
});

test("un ADMIN reabre un perdido en la etapa donde quedó", async () => {
  const { prisma, state } = mockPrisma({ status: "LOST", stageId: "stage-n", deal: { lossReason: "NEGOTIATION" } });
  await service(prisma).transition("deal-1", "REOPEN", { reason: "Volvió a escribir" }, admin);
  assert.equal(state.deal.status, "OPEN");
  assert.equal(state.deal.lossReason, null);
  assert.equal(state.deal.stageId, "stage-n");
  assert.equal(state.history.length, 0);
});

test("una etapa de otro pipeline responde 400 y un negocio inexistente 404", async () => {
  const { prisma } = mockPrisma();
  prisma.stage.findUnique = async () => ({ id: "foreign", pipelineId: "another-pipeline", probability: 10, position: 1, requirements: [] });
  await assert.rejects(service(prisma).transition("deal-1", "foreign", {}, vendedor), BadRequestException);
  await assert.rejects(service(prisma).transition("deal-9", "stage-n", {}, vendedor), NotFoundException);
  await assert.rejects(service(prisma).previewTransition("deal-9", "stage-n", vendedor), NotFoundException);
});

test("la consulta previa devuelve los pendientes, la propuesta y los productos sin escribir", async () => {
  const { prisma, state } = mockPrisma({ quotes: [{ number: "COT-000003", status: "SENT", total: "115.00" }] });
  const preview = await service(prisma).previewTransition("deal-1", "stage-n", vendedor);
  assert.deepEqual(
    preview.pending.map((p) => p.code),
    ["NEED", "NEXT_ACTIVITY"],
  );
  assert.deepEqual(preview.quote, { id: "q0", number: "COT-000003", status: "SENT", approvalStatus: null });
  assert.equal(preview.blocked, null);
  assert.equal(preview.items, 1);
  assert.equal(state.history.length, 0);
});

test("mover a la misma etapa no escribe historial", async () => {
  const { prisma, state } = mockPrisma();
  await service(prisma).transition("deal-1", "stage-a", { fromStageId: "stage-a" }, vendedor);
  assert.equal(state.history.length, 0);
});

test("cambiar la etapa al editar pasa por las mismas reglas", async () => {
  const { prisma, state } = mockPrisma();
  assert.deepEqual(await codesOf(service(prisma).updateDeal("deal-1", { stageId: "stage-n" }, vendedor)), ["NEED", "NEXT_ACTIVITY"]);
  assert.equal(state.deal.stageId, "stage-a");
  await service(prisma).updateDeal("deal-1", { need: "Catálogo", decisionMaker: "Gerente" }, vendedor);
  assert.equal(state.deal.need, "Catálogo");
});

test("CRM-18: el negocio debe quedar asociado a un contacto o empresa", async () => {
  const { prisma } = mockPrisma();
  await assert.rejects(
    service(prisma).createDeal({ pipelineId: "pipe-1", stageId: "stage-a", title: "Sin relacion", value: 50 }, vendedor),
    BadRequestException,
  );
});

test("un alta en una etapa con requisitos lista lo que falta", async () => {
  const { prisma } = mockPrisma();
  const body = { pipelineId: "pipe-1", stageId: "stage-n", title: "Directo", value: 50, companyId: "company-1" };
  assert.deepEqual(await codesOf(service(prisma).createDeal(body, vendedor)), ["NEED", "NEXT_ACTIVITY"]);
  const created = await service(prisma).createDeal({ ...body, stageId: "stage-a" }, vendedor);
  assert.equal(created.ownerId, "user-1");
});

test("CRM-106: crea negocio sin monto y registra la primera interacción de WhatsApp como completada", async () => {
  const { prisma, state } = mockPrisma();
  await service(prisma).createDeal({
    pipelineId: "pipe-1", stageId: "stage-a", title: "Prospecto", value: null,
    companyId: "company-1", channel: "WHATSAPP", contactedAt: day(todayEc),
    channelDetail: "Campaña noviembre", description: "Solicitó información de precios",
  }, vendedor);
  assert.equal(state.activities.length, 1);
  assert.equal(state.activities[0].type, "WHATSAPP");
  assert.equal(state.activities[0].status, "COMPLETED");
  assert.equal(state.activities[0].description, "Solicitó información de precios");
  assert.equal(state.activities[0].completedAt.toISOString(), ecDay(todayEc).toISOString());
});

test("CRM-21: no se crea un negocio directamente en una etapa de 100 %", async () => {
  const { prisma } = mockPrisma();
  await assert.rejects(
    service(prisma).createDeal({ pipelineId: "pipe-1", stageId: "stage-g", title: "Directo", value: 50, companyId: "company-1" }, vendedor),
    BadRequestException,
  );
});

test("CRM-20: guardar productos recalcula el valor y ordena las filas", async () => {
  const { prisma, state } = mockPrisma();
  await service(prisma).saveItems(
    "deal-1",
    [
      { description: "Pagina web", quantity: 1, unitPrice: 1400, taxRate: 15 },
      { description: "Mantenimiento", quantity: 1, unitPrice: 1000, taxRate: 12 },
    ],
    vendedor,
  );
  assert.equal(state.deal.value.toFixed(2), "2400.00");
  assert.deepEqual(
    state.items.map((i) => [i.description, i.position, i.dealId]),
    [
      ["Pagina web", 0, "deal-1"],
      ["Mantenimiento", 1, "deal-1"],
    ],
  );
});

test("CRM-20: sin productos el valor queda como estaba para escribirlo a mano", async () => {
  const { prisma, state } = mockPrisma();
  await service(prisma).saveItems("deal-1", [], vendedor);
  assert.equal(state.deal.value, 100);
});

test("CRM-20: los productos de un negocio ganado no se cambian", async () => {
  const { prisma } = mockPrisma({ status: "WON", stageId: "stage-g" });
  await assert.rejects(service(prisma).saveItems("deal-1", [], admin), ConflictException);
});

test("CRM-20: con productos el monto no se edita a mano", async () => {
  const { prisma } = mockPrisma();
  await assert.rejects(service(prisma).updateDeal("deal-1", { value: 10 }, vendedor), BadRequestException);
});

test("CRM-20: la actividad del negocio copia contacto y empresa y la asigna a quien la crea", async () => {
  const { prisma } = mockPrisma();
  const created = await service(prisma).createActivity("deal-1", { type: "CALL", subject: "Llamar al cliente" }, vendedor);
  assert.deepEqual(
    [created.dealId, created.companyId, created.contactId, created.assigneeId, created.createdById],
    ["deal-1", "company-1", "contact-1", "user-1", "user-1"],
  );
  await assert.rejects(service(prisma).completeActivity("deal-1", "ajena", vendedor), NotFoundException);
});

test("P14: la actividad del negocio acepta responsable y recordatorio con las reglas de la agenda", async () => {
  const { prisma } = mockPrisma();
  const due = new Date("2030-01-10T15:00:00-05:00");
  const reminder = new Date("2030-01-10T14:00:00-05:00");
  const created = await service(prisma).createActivity(
    "deal-1",
    { type: "MEETING", subject: "Demo", dueAt: due, reminderAt: reminder, assigneeId: "user-2" },
    vendedor
  );
  assert.deepEqual([created.assigneeId, created.createdById, created.reminderAt], ["user-2", "user-1", reminder]);
  const fails = (dto) => assert.rejects(service(prisma).createActivity("deal-1", { type: "CALL", subject: "Llamar", ...dto }, vendedor), BadRequestException);
  await fails({ reminderAt: reminder }); // sin vencimiento
  await fails({ dueAt: reminder, reminderAt: due }); // recordatorio después del vencimiento
  await fails({ completedAt: ecDay("2026-10-01"), dueAt: due, reminderAt: reminder }); // hecha con recordatorio
  prisma.user.findFirst = async () => null;
  await fails({ assigneeId: "inactivo" });
});

test("CRM-22: completar desde la ficha deja en la auditoría quién la completó", async () => {
  const { prisma, state } = mockPrisma();
  prisma.activity.findFirst = async () => ({ id: "act-1", dealId: "deal-1", status: "PENDING" });
  prisma.activity.update = async ({ data }) => data;
  const done = await service(prisma).completeActivity("deal-1", "act-1", vendedor);
  assert.equal(done.status, "COMPLETED");
  assert.deepEqual(state.audit, [{ action: "COMPLETED", entityType: "Activity", entityId: "act-1", userId: "user-1" }]);
});

const future = day("2999-01-31");

test("registrar propuesta crea la COT enviada con los totales y desactualiza la anterior", async () => {
  const { prisma, state } = mockPrisma({ quotes: [{ number: "COT-000004", status: "SENT", total: "115.00" }] });
  await service(prisma).createQuote("deal-1", { validUntil: future, requestKey: "retry-key" }, vendedor);
  assert.equal(state.quotes[0].status, "SUPERSEDED");
  const quote = state.quotes[1];
  assert.deepEqual(
    [quote.number, quote.status, quote.dealId, quote.validUntil.toISOString()],
    ["COT-000005", "SENT", "deal-1", "2999-01-31T00:00:00.000Z"],
  );
  assert.ok(quote.sentAt instanceof Date);
  assert.equal(quote.version, 1);
  assert.equal(quote.snapshot.issuer.name, "Vendedor Uno");
  assert.deepEqual([quote.subtotal, quote.tax, quote.total].map((d) => d.toFixed(2)), ["100.00", "15.00", "115.00"]);
  assert.deepEqual(state.audit.map((a) => [a.action, a.changes.quoteNumber]), [["QUOTE_SUPERSEDED", "COT-000004"], ["QUOTE_SENT", "COT-000005"]]);
  assert.deepEqual(state.audit[1].changes, { quoteNumber: "COT-000005", total: "115.00", validUntil: "2999-01-31T00:00:00.000Z" });
});

test("repetir la misma clave y datos devuelve la versión existente sin duplicarla", async () => {
  const { prisma, state } = mockPrisma();
  const input = { validUntil: future, requestKey: "retry-key" };
  await service(prisma).createQuote("deal-1", input, vendedor);
  const retried = await service(prisma).createQuote("deal-1", input, vendedor);
  assert.equal(state.quotes.length, 1);
  assert.equal(retried.quotes[0].version, 1);
  await assert.rejects(
    service(prisma).createQuote("deal-1", { ...input, validUntil: day("2999-02-01") }, vendedor),
    ConflictException,
  );
});

test("la propuesta guarda la copia de los productos en su orden, que no cambia al editarlos", async () => {
  const { prisma, state } = mockPrisma({
    items: [
      { description: "Soporte", quantity: 2, unitPrice: 10.5, taxRate: 0, position: 1 },
      { description: "Web", quantity: 1, unitPrice: 100, taxRate: 15, position: 0 },
    ],
  });
  let order;
  prisma.dealItem.findMany = async (args) => ((order = args.orderBy), [...state.items].sort((a, b) => a.position - b.position));
  await service(prisma).createQuote("deal-1", { validUntil: future }, vendedor);
  assert.deepEqual(order, { position: "asc" });
  assert.deepEqual(state.quotes[0].items, [
    { description: "Web", quantity: "1", unitPrice: "100", taxRate: 15, discountRate: 0, product: null },
    { description: "Soporte", quantity: "2", unitPrice: "10.5", taxRate: 0, discountRate: 0, product: null },
  ]);
});

test("rechazar propuesta requiere evidencia, respeta vigencia y solo cambia una vez", async () => {
  const sent = { number: "COT-000008", version: 1, status: "SENT", sentAt: day("2026-11-01"), validUntil: future };
  const { prisma, state } = mockPrisma({ quotes: [sent] });
  await service(prisma).rejectQuote("deal-1", "q0", { rejectedAt: day(todayEc), rejectionNote: "Eligió otro proveedor" }, vendedor);
  assert.equal(state.quotes[0].status, "REJECTED");
  assert.equal(state.quotes[0].rejectionNote, "Eligió otro proveedor");
  assert.equal(state.audit[0].action, "QUOTE_REJECTED");
  await assert.rejects(service(prisma).rejectQuote("deal-1", "q0", { rejectedAt: day(todayEc), rejectionNote: "Repetido" }, vendedor), ConflictException);
});

test("listado /cotizaciones: alcance del vendedor, estado y búsqueda por número, negocio o cliente", async () => {
  const calls = [];
  const prisma = {
    quote: {
      findMany: async (args) => (calls.push(args), [{ id: "q1", requestKey: "k", requestHash: "h", number: "COT-000001" }]),
      count: async (args) => (calls.push(args), 11),
    },
    $transaction: (operations) => Promise.all(operations),
  };
  const result = await service(prisma).listQuotes({ page: 2, limit: 10, status: "SENT", search: "acme" }, vendedor);
  const [list, count] = calls;
  assert.deepEqual(count.where, list.where);
  assert.deepEqual(list.where.deal, { ownerId: "user-1" });
  assert.equal(list.where.status, "SENT");
  assert.equal(list.where.OR.length, 4);
  assert.deepEqual(list.where.OR[0], { number: { contains: "acme", mode: "insensitive" } });
  assert.deepEqual([list.skip, list.take], [10, 10]);
  assert.deepEqual(result.data, [{ id: "q1", number: "COT-000001" }]);
  assert.deepEqual(result.meta, { page: 2, limit: 10, total: 11, totalPages: 2 });
  calls.length = 0;
  await service(prisma).listQuotes({ page: 1, limit: 10 }, admin);
  assert.deepEqual(calls[0].where, { deal: {} });
});

test("la propuesta exige productos, negocio abierto, envío no futuro y vigencia posterior al envío", async () => {
  await assert.rejects(service(mockPrisma({ items: [] }).prisma).createQuote("deal-1", { validUntil: future }, vendedor), BadRequestException);
  await assert.rejects(
    service(mockPrisma({ status: "WON", stageId: "stage-g" }).prisma).createQuote("deal-1", { validUntil: future }, admin),
    ConflictException,
  );
  await assert.rejects(
    service(mockPrisma({ status: "LOST" }).prisma).createQuote("deal-1", { validUntil: future }, vendedor),
    ForbiddenException,
  );
  const { prisma } = mockPrisma();
  await assert.rejects(service(prisma).createQuote("deal-1", { validUntil: future, sentAt: future }, vendedor), /no puede ser futura/);
  await assert.rejects(
    service(prisma).createQuote("deal-1", { validUntil: day("2026-01-01"), sentAt: day("2026-02-01") }, vendedor),
    /vigencia/,
  );
});

test("aceptar una propuesta guarda fecha y evidencia, dentro de su vigencia", async () => {
  const sent = { number: "COT-000001", status: "SENT", total: "115.00", sentAt: day("2026-10-01"), validUntil: day("2026-10-05") };
  const vencida = mockPrisma({ quotes: [sent] });
  await assert.rejects(
    service(vencida.prisma).acceptQuote("deal-1", "q0", { acceptedAt: day("2026-10-10"), acceptanceNote: "Orden de compra 55" }, vendedor),
    /venció/,
  );
  const { prisma, state } = mockPrisma({ quotes: [{ ...sent, validUntil: future }] });
  await assert.rejects(
    service(prisma).acceptQuote("deal-1", "q0", { acceptedAt: day("2026-09-30"), acceptanceNote: "Correo" }, vendedor),
    BadRequestException,
  );
  await service(prisma).acceptQuote("deal-1", "q0", { acceptedAt: day("2026-10-02"), acceptanceNote: "Orden de compra 55" }, vendedor);
  assert.deepEqual(
    [state.quotes[0].status, state.quotes[0].acceptedAt.toISOString(), state.quotes[0].acceptanceNote],
    ["ACCEPTED", "2026-10-02T00:00:00.000Z", "Orden de compra 55"],
  );
  assert.deepEqual(state.audit.map((a) => [a.action, a.changes]), [
    ["QUOTE_ACCEPTED", { quoteNumber: "COT-000001", acceptedAt: "2026-10-02T00:00:00.000Z", acceptanceNote: "Orden de compra 55" }],
    ["DEAL_WIN_APPROVAL_REQUESTED", { quoteNumber: "COT-000001" }],
  ]);
  await assert.rejects(
    service(prisma).acceptQuote("deal-1", "q0", { acceptedAt: day("2026-10-02"), acceptanceNote: "Otra vez" }, vendedor),
    ConflictException,
  );
  await assert.rejects(
    service(prisma).acceptQuote("deal-1", "q9", { acceptedAt: day("2026-10-02"), acceptanceNote: "Ajena" }, vendedor),
    NotFoundException,
  );
});

test("guardar productos con los mismos importes conserva la propuesta enviada", async () => {
  const quote = { number: "COT-000001", status: "SENT", subtotal: "100.00", tax: "15.00", total: "115.00" };
  const { prisma, state } = mockPrisma({ quotes: [quote] });
  await service(prisma).saveItems("deal-1", [{ description: "Web", quantity: 1, unitPrice: 100, taxRate: 15 }], vendedor);
  assert.equal(state.quotes[0].status, "SENT");
});

test("guardar productos con otros importes deja la propuesta desactualizada, sin borrarla", async () => {
  const quote = { number: "COT-000001", status: "ACCEPTED", subtotal: "100.00", tax: "15.00", total: "115.00" };
  const { prisma, state } = mockPrisma({ quotes: [quote] });
  await service(prisma).saveItems("deal-1", [{ description: "Web", quantity: 2, unitPrice: 100, taxRate: 15 }], vendedor);
  assert.equal(state.quotes.length, 1);
  assert.equal(state.quotes[0].status, "SUPERSEDED");
  // P3: el valor que recalculan los productos también queda en el historial.
  assert.deepEqual(state.audit.map((a) => [a.action, a.changes]), [
    ["UPDATED", { value: { from: "100.00", to: "200.00" } }],
    ["QUOTE_SUPERSEDED", { quoteNumber: "COT-000001" }],
  ]);
});

test("P3: editar el negocio guarda cada campo cambiado con su antes y su después", async () => {
  const { prisma, state } = mockPrisma();
  await service(prisma).updateDeal("deal-1", { need: "Catálogo nuevo", decisionMaker: "Gerente", budget: 900 }, vendedor);
  const [edit] = state.audit.filter((a) => a.action === "UPDATED");
  assert.equal(edit.entityType, "Deal");
  assert.equal(edit.userId, "user-1");
  assert.deepEqual(edit.changes, {
    need: { from: null, to: "Catálogo nuevo" },
    decisionMaker: { from: null, to: "Gerente" },
    budget: { from: null, to: "900.00" },
  });
  // Guardar sin cambios no deja una fila vacía.
  const before = state.audit.length;
  await service(prisma).updateDeal("deal-1", { need: "Catálogo nuevo" }, vendedor);
  assert.equal(state.audit.length, before);
});

test("una actividad ya realizada nace completada y no admite fecha futura", async () => {
  const { prisma } = mockPrisma();
  const done = await service(prisma).createActivity(
    "deal-1",
    { type: "CALL", subject: "Primera llamada", completedAt: ecDay("2026-10-01") },
    vendedor
  );
  assert.equal(done.status, "COMPLETED");
  assert.equal(done.completedAt.toISOString(), "2026-10-01T05:00:00.000Z");
  // CRM-22: hoy a las 23:00 en Ecuador ya es mañana en UTC, pero sigue siendo hoy.
  const lateToday = await service(prisma).createActivity(
    "deal-1",
    { type: "CALL", subject: "Llamada tarde", completedAt: new Date(`${todayEc}T23:00:00-05:00`) },
    vendedor
  );
  assert.equal(lateToday.status, "COMPLETED");
  await assert.rejects(
    service(prisma).createActivity("deal-1", { type: "CALL", subject: "Llamada", completedAt: future }, vendedor),
    BadRequestException,
  );
});

test("requisitos de etapa sin cambios no exigen ADMIN; cambiarlos sí", async () => {
  const { prisma } = mockPrisma();
  const s = service(prisma);
  await s.updateStage("stage-n", { name: "Negociación", requirements: ["NEXT_ACTIVITY", "NEED"] }, vendedor);
  await assert.rejects(s.updateStage("stage-n", { requirements: ["NEED"] }, vendedor), ForbiddenException);
  await assert.rejects(s.createStage("pipe-1", { name: "Nueva", position: 9, probability: 20, requirements: ["NEED"] }, vendedor), ForbiddenException);
  await s.createStage("pipe-1", { name: "Nueva", position: 9, probability: 20 }, vendedor);
  const updated = await s.updateStage("stage-n", { requirements: ["NEED"] }, admin);
  assert.deepEqual(updated.requirements, ["NEED"]);
});

test("CRM-27: un vendedor reutiliza el precio y la tarifa actuales del catálogo", async () => {
  const { prisma, state } = mockPrisma();
  state.products.push({ id: "product-1", code: "SERV-1", description: "Asesoría", price: "100.00", taxRate: 12, isActive: true });
  const detail = await service(prisma).saveItems("deal-1", [
    { productId: "product-1", quantity: 2, discountRate: 10 },
  ], vendedor);
  assert.deepEqual(
    [state.items[0].productId, state.items[0].description, String(state.items[0].unitPrice), state.items[0].taxRate, state.items[0].discountRate],
    ["product-1", "Asesoría", "100.00", 12, 10],
  );
  assert.equal(detail.value.toString(), "180");
});

test("CRM-27: un producto inactivo no se vuelve a seleccionar y solo ADMIN administra el catálogo", async () => {
  const { prisma, state } = mockPrisma();
  state.products.push({ id: "product-1", code: "SERV-1", description: "Asesoría", price: 100, taxRate: 12, isActive: false });
  await assert.rejects(
    service(prisma).saveItems("deal-1", [{ productId: "product-1", quantity: 1 }], vendedor),
    ConflictException,
  );
  assert.throws(
    () => service(prisma).createProduct({ code: "SERV-2", description: "Otra", price: 10, taxRate: 0 }, vendedor),
    ForbiddenException,
  );
  const product = await service(prisma).createProduct({ code: "SERV-2", description: "Otra", price: 10, taxRate: 0 }, admin);
  assert.equal(product.isActive, true);
  assert.equal(state.audit.at(-1).entityType, "Product");
});

test("P6: un abono no pasa el saldo con IVA, no es futuro y queda en la auditoría; borrarlo es de ADMIN", async () => {
  // Un producto de 100 con 15 % de IVA: se cobran 115.
  const { prisma, state } = mockPrisma();
  const tomorrowEc = new Date(Date.parse(todayEc + "T00:00:00.000Z") + 86_400_000);
  const detail = await service(prisma).addPayment("deal-1", { amount: 100, paidAt: day("2026-11-01"), note: "Transferencia" }, vendedor);
  assert.equal(detail.payments.length, 1);
  assert.deepEqual(detail.balance, { due: "115.00", paid: "100.00", pending: "15.00" });
  assert.deepEqual(
    [state.payments[0].amount, state.payments[0].paidAt.toISOString(), state.payments[0].createdById],
    [100, "2026-11-01T00:00:00.000Z", "user-1"],
  );
  assert.deepEqual(state.audit.at(-1).changes, { amount: "100.00", paidAt: "2026-11-01T00:00:00.000Z", note: "Transferencia" });
  assert.equal(state.audit.at(-1).action, "PAYMENT_ADDED");
  await assert.rejects(
    service(prisma).addPayment("deal-1", { amount: 15.01, paidAt: day("2026-11-01") }, vendedor),
    UnprocessableEntityException,
  );
  await assert.rejects(service(prisma).addPayment("deal-1", { amount: 1, paidAt: tomorrowEc }, vendedor), BadRequestException);
  // El saldo exacto sí entra, con la fecha de hoy en Ecuador.
  await service(prisma).addPayment("deal-1", { amount: 15, paidAt: day(todayEc) }, vendedor);
  assert.equal(state.payments.length, 2);
  // Otro vendedor no ve el negocio.
  await assert.rejects(
    service(prisma).addPayment("deal-1", { amount: 1, paidAt: day("2026-11-01") }, { id: "user-9", role: "VENDEDOR" }),
    (error) => error instanceof ForbiddenException && error.message === "Solo el responsable del negocio o un administrador puede registrar abonos.",
  );
  await assert.rejects(service(prisma).deletePayment("deal-1", "pay-0", vendedor), ForbiddenException);
  await assert.rejects(service(prisma).deletePayment("deal-1", "pay-9", admin), NotFoundException);
  await service(prisma).deletePayment("deal-1", "pay-0", admin);
  assert.deepEqual(state.payments.map((p) => p.id), ["pay-1"]);
  assert.deepEqual(
    [state.audit.at(-1).action, state.audit.at(-1).changes.amount],
    ["PAYMENT_DELETED", "100.00"],
  );
});

test("P6: un negocio existente sin responsable no permite abonos al VENDEDOR y uno inexistente conserva 404", async () => {
  const sinResponsable = mockPrisma({ deal: { ownerId: null } });
  await assert.rejects(
    service(sinResponsable.prisma).addPayment("deal-1", { amount: 1, paidAt: day("2026-11-01") }, vendedor),
    (error) => error instanceof ForbiddenException && error.message === "Solo el responsable del negocio o un administrador puede registrar abonos.",
  );
  await assert.rejects(
    service(sinResponsable.prisma).addPayment("no-existe", { amount: 1, paidAt: day("2026-11-01") }, vendedor),
    NotFoundException,
  );
});

test("P6: sin productos el saldo es el valor del negocio, y un rechazado no recibe abonos", async () => {
  const sinProductos = mockPrisma({ items: [] });
  await assert.rejects(
    service(sinProductos.prisma).addPayment("deal-1", { amount: 100.01, paidAt: day("2026-11-01") }, vendedor),
    UnprocessableEntityException,
  );
  await service(sinProductos.prisma).addPayment("deal-1", { amount: 100, paidAt: day("2026-11-01") }, vendedor);
  await assert.rejects(
    service(mockPrisma({ status: "REJECTED" }).prisma).addPayment("deal-1", { amount: 1, paidAt: day("2026-11-01") }, admin),
    ConflictException,
  );
});

test("P1: los días sin actividad de la etapa los cambia solo un ADMIN", async () => {
  const { prisma } = mockPrisma();
  await assert.rejects(service(prisma).updateStage("stage-a", { staleDays: 7 }, vendedor), ForbiddenException);
  await assert.rejects(
    service(prisma).createStage("pipe-1", { name: "Seguimiento", position: 9, probability: 20, staleDays: 7 }, vendedor),
    ForbiddenException,
  );
  assert.equal((await service(prisma).updateStage("stage-a", { staleDays: 7 }, admin)).staleDays, 7);
  // Guardar sin cambiarlos (el formulario los reenvía) no exige ADMIN.
  assert.equal((await service(prisma).updateStage("stage-a", { name: "Contacto", staleDays: 7 }, vendedor)).name, "Contacto");
});

const REVERSE_MSG = "Esta venta ya tiene factura; anúlala en Wave Billing antes de reversar.";
const DELETE_MSG = "Esta venta ya tiene factura; anúlala en Wave Billing antes de eliminar.";
const blocked = (message) => (error) => error instanceof ConflictException && error.message === message;

test("un ganado con factura SENT o AUTHORIZED no se reversa ni se mueve a una etapa anterior", async () => {
  for (const handoff of ["SENT", "AUTHORIZED"])
    for (const to of ["REOPEN", "stage-a"]) {
      const { prisma, state } = mockPrisma({ status: "WON", stageId: "stage-g", handoff });
      await assert.rejects(service(prisma).transition("deal-1", to, { reason: "Error" }, admin), blocked(REVERSE_MSG));
      assert.equal(state.deal.status, "WON");
    }
});

test("un ganado con entrega RETURNED o sin entrega sí se reabre", async () => {
  for (const handoff of ["RETURNED", null]) {
    const { prisma, state } = mockPrisma({ status: "WON", stageId: "stage-g", handoff });
    await service(prisma).transition("deal-1", "REOPEN", { reason: "Error" }, admin);
    assert.equal(state.deal.status, "OPEN");
  }
});

test("reversar: PENDING bloquea; FAILED sin respuesta de Billing bloquea con su mensaje; FAILED por otro motivo no", async () => {
  const wonWith = (extra) => mockPrisma({ status: "WON", stageId: "stage-g", ...extra });
  await assert.rejects(service(wonWith({ handoff: "PENDING" }).prisma).transition("deal-1", "REOPEN", { reason: "Error" }, admin), blocked(REVERSE_MSG));
  await assert.rejects(
    service(wonWith({ handoff: "FAILED", handoffMessages: ["No se pudo contactar a Wave Billing."] }).prisma).transition("deal-1", "REOPEN", { reason: "Error" }, admin),
    blocked("No se sabe si Wave Billing emitió la factura; usa Reintentar antes de reversar."),
  );
  const { prisma, state } = wonWith({ handoff: "FAILED", handoffMessages: ["RUC inválido"] });
  await service(prisma).transition("deal-1", "REOPEN", { reason: "Error" }, admin);
  assert.equal(state.deal.status, "OPEN");
});

test("eliminar un negocio con entrega en curso o dudosa es 409 sea cual sea su estado", async () => {
  await assert.rejects(service(mockPrisma({ status: "OPEN", handoff: "SENT" }).prisma).deleteDeal("deal-1", admin), blocked(DELETE_MSG));
  await assert.rejects(
    service(mockPrisma({ status: "OPEN", handoff: "FAILED", handoffMessages: ["No se pudo contactar a Wave Billing."] }).prisma).deleteDeal("deal-1", admin),
    blocked("No se sabe si Wave Billing emitió la factura; usa Reintentar antes de eliminar."),
  );
  await service(mockPrisma({ status: "OPEN", handoff: "FAILED", handoffMessages: ["RUC inválido"] }).prisma).deleteDeal("deal-1", admin);
});

test("la papelera no borra un rechazado con entrega a Billing", async () => {
  const { prisma, state } = mockPrisma({ handoff: "AUTHORIZED" });
  prisma.deal.findMany = async () => [{ id: "deal-1", title: "N", value: new Prisma.Decimal(50), lossReason: "OTHER", lossDetail: null, contactId: null, companyId: null, ownerId: "user-1" }];
  await assert.rejects(service(prisma).deleteRejected(["deal-1"], vendedor), blocked(DELETE_MSG));
  assert.equal(state.deleted, undefined);
});

test("deleteDeal: un ADMIN no elimina un ganado con factura, pero sí uno sin ella", async () => {
  for (const handoff of ["SENT", "AUTHORIZED"])
    await assert.rejects(service(mockPrisma({ status: "WON", stageId: "stage-g", handoff }).prisma).deleteDeal("deal-1", admin), blocked(DELETE_MSG));
  await service(mockPrisma({ status: "WON", stageId: "stage-g", handoff: "RETURNED" }).prisma).deleteDeal("deal-1", admin);
  await service(mockPrisma({ status: "WON", stageId: "stage-g" }).prisma).deleteDeal("deal-1", admin);
});

// --- CRM-105: alcance por rol y aprobación de cierre ---
const ajeno = { id: "user-2", role: "VENDEDOR" };
const APPROVAL = /Requiere aprobación del administrador antes de cerrar como ganado/;
const accepted = (extra = {}) => ({ number: "COT-000001", status: "ACCEPTED", subtotal: "100.00", tax: "15.00", total: "115.00", ...extra });
const closing = { closedAt: day("2026-10-01"), paymentConfirmed: true };
const actions = (state) => state.audit.map((a) => a.action);

test("CRM-105: un VENDEDOR recibe 404 en cualquier operación sobre un negocio ajeno y no escribe nada", async () => {
  const { prisma, state } = mockPrisma({ quotes: [accepted({ approvalStatus: "APPROVED" })] });
  const s = service(prisma);
  for (const attempt of [
    () => s.findDeal("deal-1", ajeno),
    () => s.updateDeal("deal-1", { title: "Robado" }, ajeno),
    () => s.deleteDeal("deal-1", ajeno),
    () => s.saveItems("deal-1", [], ajeno),
    () => s.createQuote("deal-1", { requestKey: "k", validUntil: future }, ajeno),
    () => s.acceptQuote("deal-1", "q0", { acceptedAt: day("2026-10-01"), acceptanceNote: "OC" }, ajeno),
    () => s.rejectQuote("deal-1", "q0", { rejectedAt: day("2026-10-01"), rejectionNote: "No" }, ajeno),
    () => s.requestWinApproval("deal-1", "q0", ajeno),
    () => s.createActivity("deal-1", { type: "CALL", subject: "Llamar" }, ajeno),
    () => s.previewTransition("deal-1", "WON", ajeno),
    ...["WON", "LOST", "REJECTED", "stage-g", "stage-n"].map((to) => () =>
      s.transition("deal-1", to, { ...closing, lossReason: "OTHER" }, ajeno)),
  ])
    await assert.rejects(attempt(), NotFoundException);
  assert.equal(state.deal.status, "OPEN");
  assert.equal(state.audit.length + state.history.length + state.activities.length, 0);
});

test("CRM-105: un VENDEDOR no puede leer un negocio sin responsable", async () => {
  const { prisma } = mockPrisma({ deal: { ownerId: null } });
  await assert.rejects(service(prisma).findDeal("deal-1", vendedor), NotFoundException);
});

test("CRM-105: solo un ADMIN pasa un negocio a otro responsable", async () => {
  const { prisma, state } = mockPrisma();
  await assert.rejects(service(prisma).updateDeal("deal-1", { ownerId: "user-2" }, vendedor), ForbiddenException);
  await service(prisma).updateDeal("deal-1", { ownerId: "user-1" }, vendedor);
  await service(prisma).updateDeal("deal-1", { ownerId: "user-2" }, admin);
  assert.equal(state.deal.ownerId, "user-2");
});

test("CRM-105: sin aprobación vigente un VENDEDOR no gana por ningún camino (409), aunque falten otros datos", async () => {
  for (const approvalStatus of [null, "PENDING_APPROVAL", "REJECTED"])
    for (const run of [
      (s) => s.transition("deal-1", "WON", closing, vendedor),
      (s) => s.transition("deal-1", "stage-g", {}, vendedor),
      (s) => s.updateDeal("deal-1", { stageId: "stage-g" }, vendedor),
    ]) {
      const { prisma, state } = mockPrisma({ stageId: "stage-n", deal: { need: ready.need }, quotes: [accepted({ approvalStatus })] });
      await assert.rejects(run(service(prisma)), (e) => e instanceof ConflictException && APPROVAL.test(e.message));
      assert.equal(state.deal.status, "OPEN");
      assert.equal(state.deal.stageId, "stage-n");
    }
  const { prisma } = mockPrisma({ quotes: [accepted({ approvalStatus: "PENDING_APPROVAL" })] });
  assert.match((await service(prisma).previewTransition("deal-1", "WON", vendedor)).blocked, APPROVAL);
  assert.equal((await service(prisma).previewTransition("deal-1", "WON", admin)).blocked, null);
});

test("CRM-105: aceptar → observar con motivo → reenviar → aprobar → el VENDEDOR gana, todo auditado", async () => {
  const { prisma, state } = mockPrisma({ deal: { need: ready.need }, quotes: [accepted({ status: "SENT", sentAt: day("2026-10-01"), validUntil: future })] });
  const s = service(prisma);
  await s.acceptQuote("deal-1", "q0", { acceptedAt: day("2026-10-02"), acceptanceNote: "OC 55" }, vendedor);
  assert.equal(state.quotes[0].approvalStatus, "PENDING_APPROVAL");
  await assert.rejects(s.requestWinApproval("deal-1", "q0", vendedor), ConflictException); // ya pedida
  await assert.rejects(s.approveWin("deal-1", "q0", {}, vendedor), ForbiddenException);
  await assert.rejects(s.rejectWinApproval("deal-1", "q0", { reason: "x" }, vendedor), ForbiddenException);
  await s.rejectWinApproval("deal-1", "q0", { reason: "Falta el RUC" }, admin);
  assert.deepEqual([state.deal.status, state.quotes[0].approvalStatus, state.quotes[0].approvalNote], ["OPEN", "REJECTED", "Falta el RUC"]);
  await assert.rejects(s.approveWin("deal-1", "q0", {}, admin), ConflictException); // ya no está pendiente
  await assert.rejects(s.transition("deal-1", "WON", closing, vendedor), APPROVAL);
  await s.requestWinApproval("deal-1", "q0", vendedor);
  assert.deepEqual([state.quotes[0].approvalStatus, state.quotes[0].approvalNote], ["PENDING_APPROVAL", null]);
  await s.approveWin("deal-1", "q0", { note: "Correcto" }, admin);
  assert.deepEqual(
    [state.quotes[0].approvalStatus, state.quotes[0].approvedById, state.quotes[0].approvalNote, state.quotes[0].approvedAt instanceof Date],
    ["APPROVED", "admin-1", "Correcto", true],
  );
  await s.transition("deal-1", "WON", closing, vendedor);
  assert.equal(state.deal.status, "WON");
  assert.deepEqual(
    state.audit.map((a) => [a.action, a.userId]),
    [
      ["QUOTE_ACCEPTED", "user-1"],
      ["DEAL_WIN_APPROVAL_REQUESTED", "user-1"],
      ["DEAL_WIN_APPROVAL_REJECTED", "admin-1"],
      ["DEAL_WIN_APPROVAL_REQUESTED", "user-1"],
      ["DEAL_WIN_APPROVED", "admin-1"],
      ["WON", "user-1"],
    ],
  );
  assert.equal(state.audit[2].changes.reason, "Falta el RUC");
});

test("CRM-105: solo se aprueba una cotización aceptada del negocio, abierto", async () => {
  const s = (options) => service(mockPrisma(options).prisma);
  await assert.rejects(s({ quotes: [accepted({ status: "SENT" })] }).requestWinApproval("deal-1", "q0", vendedor), ConflictException);
  await assert.rejects(s({ quotes: [] }).requestWinApproval("deal-1", "q9", vendedor), NotFoundException);
  const pending = accepted({ approvalStatus: "PENDING_APPROVAL" });
  for (const status of ["LOST", "REJECTED", "WON"])
    await assert.rejects(s({ status, quotes: [pending] }).approveWin("deal-1", "q0", {}, admin), ConflictException);
});

test("CRM-105: registrar otra versión invalida la aprobación y la nueva vuelve a exigirla", async () => {
  const { prisma, state } = mockPrisma({ deal: { need: ready.need }, quotes: [accepted({ version: 1, approvalStatus: "APPROVED", approvedById: "admin-1" })] });
  const s = service(prisma);
  await s.createQuote("deal-1", { requestKey: "k2", validUntil: future }, vendedor);
  assert.deepEqual([state.quotes[0].status, state.quotes[0].approvalStatus, state.quotes[0].approvedById], ["SUPERSEDED", null, null]);
  assert.deepEqual(actions(state), ["DEAL_WIN_APPROVAL_INVALIDATED", "QUOTE_SUPERSEDED", "QUOTE_SENT"]);
  await s.acceptQuote("deal-1", "q1", { acceptedAt: day(todayEc), acceptanceNote: "OC 56" }, vendedor);
  await assert.rejects(s.transition("deal-1", "WON", closing, vendedor), APPROVAL);
  // La aprobación de v1 no sirve para v2: hay que aprobar ese quoteId.
  await assert.rejects(s.approveWin("deal-1", "q0", {}, admin), ConflictException);
  await s.approveWin("deal-1", "q1", {}, admin);
  await s.transition("deal-1", "WON", closing, vendedor);
  assert.equal(state.deal.status, "WON");
});

test("CRM-105: cambiar productos o descuentos invalida la aprobación aunque el total no cambie; guardar lo mismo, no", async () => {
  const line = { productId: null, description: "Web", quantity: 1, unitPrice: 100, taxRate: 15, discountRate: 0 };
  const options = () => ({ items: [line], quotes: [accepted({ approvalStatus: "APPROVED", approvedById: "admin-1" })] });
  const same = mockPrisma(options());
  await service(same.prisma).saveItems("deal-1", [{ ...line, quantity: "1.00", unitPrice: "100" }], vendedor);
  assert.equal(same.state.quotes[0].approvalStatus, "APPROVED");
  for (const changed of [
    { ...line, description: "Tienda" },
    { ...line, unitPrice: 200, discountRate: 50 },
    { ...line, quantity: 2 },
  ]) {
    const { prisma, state } = mockPrisma(options());
    await service(prisma).saveItems("deal-1", [changed], vendedor);
    assert.deepEqual([state.quotes[0].approvalStatus, state.quotes[0].approvedById], [null, null]);
    assert.ok(actions(state).includes("DEAL_WIN_APPROVAL_INVALIDATED"));
    await assert.rejects(service(prisma).transition("deal-1", "WON", closing, vendedor));
    assert.equal(state.deal.status, "OPEN");
  }
});

test("CRM-105: un ADMIN cierra sin aprobación previa y su cierre queda como aprobación", async () => {
  for (const approvalStatus of [null, "PENDING_APPROVAL", "REJECTED"]) {
    const { prisma, state } = mockPrisma({ deal: { need: ready.need }, quotes: [accepted({ approvalStatus })] });
    await service(prisma).transition("deal-1", "WON", closing, admin);
    assert.deepEqual([state.deal.status, state.quotes[0].approvalStatus, state.quotes[0].approvedById], ["WON", "APPROVED", "admin-1"]);
    assert.deepEqual(actions(state), ["DEAL_WIN_APPROVED", "WON"]);
    assert.ok(state.audit[1].changes.approvedBy);
  }
  // Ya aprobada no se vuelve a aprobar, y sin la aceptación del cliente tampoco gana un ADMIN.
  const ready2 = mockPrisma({ deal: { need: ready.need }, quotes: [accepted({ approvalStatus: "APPROVED" })] });
  await service(ready2.prisma).transition("deal-1", "WON", closing, admin);
  assert.deepEqual(actions(ready2.state), ["WON"]);
  const sent = mockPrisma({ deal: { need: ready.need }, quotes: [accepted({ status: "SENT" })] });
  assert.deepEqual(await codesOf(service(sent.prisma).transition("deal-1", "WON", closing, admin)), ["ACCEPTANCE"]);
});

test("CRM-105: pedir la aprobación avisa por correo a los ADMIN activos; si el correo falla, la petición queda", async () => {
  const { prisma, state } = mockPrisma({ quotes: [accepted()] });
  const sent = [];
  let where;
  prisma.user.findMany = async (args) => ((where = args.where), [{ name: "Admin Uno", email: "admin@example.com" }, { name: "Admin Dos", email: "dos@example.com" }]);
  const mailer = { sendWinApprovalRequest: async (...args) => void sent.push(args) };
  await new PipelineService(prisma, undefined, mailer).requestWinApproval("deal-1", "q0", vendedor);
  assert.deepEqual(where, { role: "ADMIN", active: true, activatedAt: { not: null }, id: { not: "user-1" } });
  assert.deepEqual(sent.map(([to, ...rest]) => [to.email, ...rest]), [
    ["admin@example.com", "Vendedor Uno", "Contrato", "COT-000001", "/pipeline/deal-1"],
    ["dos@example.com", "Vendedor Uno", "Contrato", "COT-000001", "/pipeline/deal-1"],
  ]);
  state.quotes[0].approvalStatus = null;
  const broken = { sendWinApprovalRequest: async () => { throw new Error("SMTP caído"); } };
  const failing = new PipelineService(prisma, undefined, broken);
  const warnings = [];
  failing.logger.warn = (message) => warnings.push(message);
  await failing.requestWinApproval("deal-1", "q0", vendedor);
  assert.equal(state.quotes[0].approvalStatus, "PENDING_APPROVAL");
  prisma.user.findMany = async () => { throw new Error("base caída"); };
  state.quotes[0].approvalStatus = null;
  await failing.requestWinApproval("deal-1", "q0", vendedor);
  assert.equal(state.quotes[0].approvalStatus, "PENDING_APPROVAL");
  assert.equal(warnings.length, 2);
});

test("CRM-105: /cotizaciones filtra las aceptadas pendientes de aprobación de negocios abiertos", async () => {
  const { prisma } = mockPrisma();
  let where;
  prisma.quote.findMany = async (args) => ((where = args.where), []);
  prisma.quote.count = async () => 0;
  prisma.$transaction = (operations) => Promise.all(operations);
  await service(prisma).listQuotes({ page: 1, limit: 10, approval: "PENDING_APPROVAL" }, vendedor);
  assert.deepEqual(where.deal, { ownerId: "user-1" });
  assert.deepEqual(where.AND, [{ status: "ACCEPTED", approvalStatus: "PENDING_APPROVAL", deal: { status: "OPEN" } }]);
});
