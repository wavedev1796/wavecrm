import { expect, test } from "vitest";
import { toEntries } from "./entries";
import { event, pendingCall } from "./timeline-fixture";

const at = (day: string) => `2026-10-${day}T12:00:00.000Z`;
const action = (id: string, name: string, changes: object | null, day: string) =>
  event(id, at(day), { event: { action: name, changes: changes as Record<string, unknown> | null } });

test("cada tipo lleva su etiqueta, título, autor y fecha, en el orden del API", () => {
  const entries = toEntries([
    pendingCall,
    event("NOTE:n1", at("02"), {
      kind: "NOTE",
      author: null,
      note: { id: "n1", content: "Prefiere <b>correo</b>", mentions: [], editedAt: null, canEdit: false },
    }),
    event("STAGE:h1", at("01"), { kind: "STAGE", stage: { from: null, to: { id: "s1", name: "Propuesta" }, reason: null } }),
    event("STAGE:h2", at("01"), {
      kind: "STAGE",
      stage: { from: { id: "s2", name: "Negociación" }, to: { id: "s1", name: "Contactado" }, reason: "El cliente pausó la compra" },
    }),
  ]);
  expect(entries.map((e) => e.id)).toEqual(["ACTIVITY:a1", "NOTE:n1", "STAGE:h1", "STAGE:h2"]);
  expect(entries[0]).toMatchObject({
    type: "Llamada",
    title: "Llamar a Maria",
    pending: { id: "a1", subject: "Llamar a Maria" },
    deal: { id: "d1", title: "Cuenta Andina" },
  });
  expect(entries[0]?.detail).toMatch(/^Pendiente · Zaith · 3 oct.* 2026.*7:00.* · Vence el 12 oct.* 2026$/);
  expect(entries[1]).toMatchObject({ type: "Nota", title: "Nota registrada", note: "Prefiere <b>correo</b>" });
  expect(entries[1]?.detail).toMatch(/^Usuario no disponible · [^·]+$/);
  expect(entries[1]?.editable).toBeUndefined();
  expect(entries[2]).toMatchObject({ type: "Cambio de etapa", title: "Creado en Propuesta", note: null });
  expect(entries[3]).toMatchObject({ title: "Negociación → Contactado", note: "Motivo: El cliente pausó la compra" });
});

test("CRM-26: una nota editada y con menciones lo dice; si quien mira puede, trae lo necesario para editarla", () => {
  const [note] = toEntries([
    event("NOTE:n2", at("05"), {
      kind: "NOTE",
      note: {
        id: "n2",
        content: "Revisar precio",
        mentions: [
          { id: "u2", name: "Luis" },
          { id: "u3", name: "Ana" },
        ],
        editedAt: at("06"),
        canEdit: true,
      },
    }),
  ]);
  expect(note?.detail).toMatch(/^Zaith · 5 oct.* · Editada · Menciona a Luis, Ana$/);
  expect(note?.editable).toEqual({ id: "n2", content: "Revisar precio", mentionIds: ["u2", "u3"] });
});

test("una actividad realizada no se completa ni muestra vencimiento", () => {
  const [done] = toEntries([
    event("ACTIVITY:a2", at("04"), {
      kind: "ACTIVITY",
      activity: {
        id: "a2",
        type: "MEETING",
        status: "COMPLETED",
        subject: "Demo",
        description: "Fue bien",
        dueAt: "2026-10-04T05:00:00.000Z",
        completedAt: at("04"),
        assignee: null,
      },
    }),
  ]);
  expect(done).toMatchObject({ type: "Reunión", title: "Demo", note: "Fue bien" });
  expect(done?.pending).toBeUndefined();
  expect(done?.detail).not.toMatch(/Vence/);
});

test("muestra en el historial quién completó, canceló, editó o borró una actividad y qué cambió", () => {
  const entries = toEntries([
    event("EVENT:done", at("04"), {
      event: { entityType: "Activity", action: "COMPLETED", activitySubject: "Llamar a Ana", changes: { status: { from: "PENDING", to: "COMPLETED" } } },
    }),
    event("EVENT:cancel", at("03"), {
      event: { entityType: "Activity", action: "CANCELLED", activitySubject: "Enviar correo", changes: { status: { from: "PENDING", to: "CANCELLED" } } },
    }),
    event("EVENT:update", at("02"), {
      event: { entityType: "Activity", action: "UPDATED", activitySubject: "Visita", changes: { dueAt: { from: "2026-10-02T15:00:00.000Z", to: "2026-10-05T15:00:00.000Z" } } },
    }),
    event("EVENT:delete", at("01"), {
      event: { entityType: "Activity", action: "DELETED", activitySubject: "Actividad antigua", changes: { subject: "Actividad antigua" } },
    }),
  ]);
  expect(entries.map(({ title }) => title)).toEqual([
    "Actividad completada: Llamar a Ana",
    "Actividad cancelada: Enviar correo",
    "Actividad actualizada: Visita",
    "Actividad eliminada: Actividad antigua",
  ]);
  expect(entries[0]?.note).toBe("Estado: Pendiente → Completada");
  expect(entries[2]?.note).toMatch(/^Vencimiento: .* → /);
  expect(entries.every((entry) => entry.type === "Cambio en actividad")).toBe(true);
});

test("cierres, propuestas, reapertura y borrado dejan su evento; lo desconocido se omite", () => {
  const entries = toEntries([
    action("e1", "QUOTE_SENT", { quoteNumber: "COT-000001", total: "135.00", validUntil: "2026-11-30T00:00:00.000Z" }, "10"),
    action("e2", "QUOTE_SUPERSEDED", { quoteNumber: "COT-000001" }, "11"),
    action("e3", "QUOTE_ACCEPTED", { quoteNumber: "COT-000002", acceptanceNote: "Orden 55" }, "12"),
    action("e4", "LOST", { lossReason: "NEED_POSTPONED", followUpAt: "2027-01-18T00:00:00.000Z" }, "13"),
    action("e5", "REJECTED", { lossReason: "DO_NOT_CONTACT", quotes: ["COT-000002"], cancelledActivities: 2 }, "14"),
    action("e6", "QUOTE_FUTURO", {}, "15"),
    action("e7", "toString", {}, "15"),
    action("e8", "WON", { quoteNumber: "COT-000003" }, "16"),
    action("e9", "REOPENED", { from: "WON", reason: "Anuló la orden" }, "17"),
    action("e10", "LOST", { lossReason: "NEGOTIATION", lossDetail: "Precio" }, "18"),
    action("e11", "REJECTED", { quotes: ["COT-1", "COT-2"], cancelledActivities: 1 }, "19"),
    action("e12", "DELETED", { title: "Cuenta vieja", value: "50.00", lossReason: "COMMERCIAL_RISK", lossDetail: "Duplicado" }, "20"),
    action("e13", "WON", null, "21"),
    action("e14", "QUOTE_SENT", {}, "22"),
    action("e15", "REOPENED", {}, "23"),
    action("e16", "QUOTE_ACCEPTED", {}, "24"),
    action("e17", "QUOTE_SUPERSEDED", {}, "25"),
    action("e18", "DELETED", {}, "26"),
    action("e19", "LOST", {}, "26"),
    action("e20", "REJECTED", { quotes: [] }, "26"),
    event("EVENT:x", at("27"), {}),
    event("ACTIVITY:x", at("27"), { kind: "ACTIVITY" }),
    event("NOTE:x", at("27"), { kind: "NOTE" }),
    event("STAGE:x", at("27"), { kind: "STAGE" }),
    event("OTRO:x", at("27"), { kind: "OTRO" as never }),
  ]);
  expect(entries.map((e) => [e.type, e.title, e.note])).toEqual([
    ["Evento del negocio", expect.stringMatching(/^Propuesta COT-000001 enviada · .*135,00$/), expect.stringMatching(/^Vigente hasta 30 nov.* 2026$/)],
    ["Evento del negocio", "Propuesta COT-000001 desactualizada por cambios en los productos", null],
    ["Evento del negocio", "Propuesta COT-000002 aceptada", "Orden 55"],
    ["Evento del negocio", "Perdido · Necesidad aplazada", expect.stringMatching(/^Seguimiento programado para 18 ene.* 2027$/)],
    ["Evento del negocio", "Rechazado · Cliente solicita no ser contactado", "1 propuesta rechazada · 2 actividades canceladas"],
    ["Evento del negocio", "Ganado · cotización COT-000003", null],
    ["Evento del negocio", "Reabierto", "Motivo: Anuló la orden"],
    ["Evento del negocio", "Perdido · Problemas de negociación", "Precio"],
    ["Evento del negocio", "Rechazado · ", "2 propuestas rechazadas · 1 actividad cancelada"],
    ["Evento del negocio", "Negocio «Cuenta vieja» eliminado", "Motivo: Riesgo comercial · Duplicado"],
    ["Evento del negocio", "Ganado · cotización ", null],
    ["Evento del negocio", expect.stringMatching(/^Propuesta {2}enviada · .*0,00$/), null],
    ["Evento del negocio", "Reabierto", null],
    ["Evento del negocio", "Propuesta  aceptada", null],
    ["Evento del negocio", "Propuesta  desactualizada por cambios en los productos", null],
    ["Evento del negocio", "Negocio «» eliminado", null],
    ["Evento del negocio", "Perdido · ", null],
    ["Evento del negocio", "Rechazado · ", "0 propuestas rechazadas · 0 actividades canceladas"],
  ]);
});

test("P6 y P8: los abonos dejan su evento y el ganado dice si se comprobó el pago", () => {
  const entries = toEntries([
    action("e1", "PAYMENT_ADDED", { amount: "250.50", paidAt: "2026-11-12T00:00:00.000Z", note: "Transferencia" }, "10"),
    action("e2", "PAYMENT_DELETED", { amount: "250.50", paidAt: "2026-11-12T00:00:00.000Z", note: null }, "11"),
    action("e3", "WON", { quoteNumber: "COT-000004", paymentConfirmed: true }, "12"),
    action("e4", "PAYMENT_ADDED", {}, "13"),
  ]);
  expect(entries.map((e) => [e.title, e.note])).toEqual([
    [expect.stringMatching(/^Abono de .*250,50 registrado$/), expect.stringMatching(/^Pagado el 12 nov.* 2026 · Transferencia$/)],
    [expect.stringMatching(/^Abono de .*250,50 borrado$/), expect.stringMatching(/^Pagado el 12 nov.* 2026$/)],
    ["Ganado · cotización COT-000004", "Pago comprobado"],
    [expect.stringMatching(/^Abono de .*0,00 registrado$/), null],
  ]);
});

test("P3: editar el negocio muestra «campo: antes → después» por línea, con montos, fechas y Sí/No legibles", () => {
  const largo = "x".repeat(120);
  const [entry] = toEntries([
    action("e1", "UPDATED", {
      title: { from: "Contrato", to: "Contrato anual" },
      value: { from: "100.00", to: "1250.50" },
      owner: { from: "Luis", to: null },
      expectedClose: { from: null, to: "2026-12-01T00:00:00.000Z" },
      viable: { from: null, to: true },
      need: { from: null, to: largo },
      desconocido: { from: 1, to: 2 },
    }, "14"),
  ]);
  expect(entry!.title).toBe("Negocio editado");
  const lines = entry!.note!.split("\n");
  expect(lines).toHaveLength(6);
  expect(lines[0]).toBe("Nombre: Contrato → Contrato anual");
  expect(lines[1]).toMatch(/^Valor: .*100,00 → .*1\.250,50$/);
  expect(lines[2]).toBe("Responsable: Luis → Sin dato");
  expect(lines[3]).toMatch(/^Cierre estimado: Sin dato → 1 dic.* 2026$/);
  expect(lines[4]).toBe("Viable: Sin dato → Sí");
  expect(lines[5]).toBe(`Necesidad: Sin dato → ${"x".repeat(79)}…`);
});

test("los eventos de facturación llevan el número de factura o el mensaje del error", () => {
  const [sent, failed, status, reissued, emailed] = toEntries([
    action("b1", "BILLING_SENT", { quoteNumber: "COT-000004", status: "SENT", sequential: "000000012" }, "10"),
    action("b2", "BILLING_FAILED", { quoteNumber: "COT-000004", status: "FAILED", message: "No se pudo contactar a Wave Billing." }, "11"),
    action("b3", "BILLING_STATUS", { quoteNumber: "COT-000004", from: "SENT", status: "AUTHORIZED" }, "12"),
    action("b4", "BILLING_REISSUED", { quoteNumber: "COT-000004", sequential: "000000013", status: "SENT" }, "13"),
    action("b5", "BILLING_EMAILED", { quoteNumber: "COT-000004", email: "ana@acme.ec" }, "14"),
  ]);
  expect(sent).toMatchObject({ title: "Enviada a facturación · factura 000000012", note: null });
  expect(failed).toMatchObject({ title: "No se pudo enviar a facturación", note: "No se pudo contactar a Wave Billing." });
  expect(status).toMatchObject({ title: "Factura: Autorizada", note: "Antes: En el SRI" });
  expect(reissued?.title).toBe("Factura reemitida · factura 000000013");
  expect(emailed).toMatchObject({ title: "Factura reenviada por correo", note: "ana@acme.ec" });
});

test("CRM-105: el historial cuenta la petición, la decisión, la invalidación y quién aprobó el cierre", () => {
  const entries = toEntries([
    action("a1", "DEAL_WIN_APPROVAL_REQUESTED", { quoteNumber: "COT-000001" }, "01"),
    action("a2", "DEAL_WIN_APPROVAL_REJECTED", { quoteNumber: "COT-000001", reason: "Falta el RUC" }, "02"),
    action("a3", "DEAL_WIN_APPROVED", { quoteNumber: "COT-000001", note: "Correcto" }, "03"),
    action("a4", "DEAL_WIN_APPROVAL_INVALIDATED", { quoteNumber: "COT-000001" }, "04"),
    action("a5", "WON", { quoteNumber: "COT-000001", paymentConfirmed: true, approvedBy: "Eduardo" }, "05"),
  ]);
  expect(entries.map((entry) => [entry.title, entry.note])).toEqual([
    ["Aprobación de cierre solicitada · cotización COT-000001", null],
    ["Cierre observado · cotización COT-000001", "Motivo: Falta el RUC"],
    ["Cierre aprobado · cotización COT-000001", "Correcto"],
    ["Aprobación invalidada · cotización COT-000001", "Cambiaron los productos o la versión: hay que aprobar de nuevo."],
    ["Ganado · cotización COT-000001", "Pago comprobado · Aprobado por Eduardo"],
  ]);
});
