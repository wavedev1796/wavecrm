import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { completeTransitionAction, saveTransitionAction } from "./actions";
import { previewTransition } from "./transition-preview";
import { TransitionDialog } from "./transition-dialog";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("./actions", () => ({
  completeTransitionAction: vi.fn(),
  saveTransitionAction: vi.fn(),
}));
vi.mock("./transition-preview", () => ({ previewTransition: vi.fn() }));
const preview = vi.mocked(previewTransition);
const complete = vi.mocked(completeTransitionAction);
const pending = (...codes: string[]) =>
  codes.map((code) => ({ code, message: "Falta " + code + "." })) as never;

function view(to = "s2", targetName = "Negociación") {
  const props = { onCancel: vi.fn(), onDone: vi.fn() };
  render(
    <TransitionDialog
      deal={{ id: "d1", title: "Cuenta Andina", stageId: "s1" }}
      to={to}
      targetName={targetName}
      contacts={[{ id: "c1", name: "Ana Paz" }]}
      users={[{ id: "u1", name: "Eduardo" }]}
      {...props}
    />,
  );
  return props;
}

test("sin pendientes pide confirmar con una observación opcional y mueve con la etapa vista", async () => {
  preview.mockResolvedValue({ data: { pending: [], quote: null, items: 0 } });
  complete.mockResolvedValue({ done: true });
  const user = userEvent.setup();
  const { onDone } = view();
  await screen.findByText("Cuenta Andina cumple los requisitos para pasar a Negociación. Confirma el cambio.");
  expect(preview).toHaveBeenCalledWith("d1", "s2");
  expect(complete).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("Observaciones"), "Cliente confirmó por llamada");
  await user.click(screen.getByRole("button", { name: "Guardar y continuar" }));
  await waitFor(() => expect(onDone).toHaveBeenCalledWith("Cuenta Andina pasó a Negociación."));
  const [dealId, to, from, form] = complete.mock.calls[0]!;
  expect([dealId, to, from]).toEqual(["d1", "s2", "s1"]);
  expect(form.get("observation")).toBe("Cliente confirmó por llamada");
  expect(refresh).toHaveBeenCalledOnce();
});

test("si el negocio se movió pero la observación falló, avisa con ese mensaje", async () => {
  preview.mockResolvedValue({ data: { pending: [], quote: null, items: 0 } });
  complete.mockResolvedValue({ done: true, warning: "El negocio cambió de etapa, pero la observación no se guardó: x" });
  const user = userEvent.setup();
  const { onDone } = view();
  await user.click(await screen.findByRole("button", { name: "Guardar y continuar" }));
  await waitFor(() =>
    expect(onDone).toHaveBeenCalledWith("El negocio cambió de etapa, pero la observación no se guardó: x"),
  );
});

test("con pendientes lista lo que falta y pide cada dato", async () => {
  preview.mockResolvedValue({ data: { pending: pending("CONTACT", "NEED", "NEXT_ACTIVITY", "REASON"), quote: null, items: 0 } });
  view();
  expect(await screen.findByText("Falta NEED.")).toBeInTheDocument();
  expect(screen.getByText(/Para pasar Cuenta Andina a Negociación/)).toBeInTheDocument();
  expect(screen.getByLabelText("Contacto")).toHaveClass("select-control");
  expect(screen.getByLabelText("Necesidad del cliente")).toBeInTheDocument();
  expect(screen.getByLabelText("Programada para")).toHaveAttribute("type", "date");
  expect(screen.getByLabelText("Motivo del cambio")).toBeInTheDocument();
  expect(complete).not.toHaveBeenCalled();
});

test("al confirmar envía lo escrito y, si sigue faltando algo, vuelve a pedirlo sin cerrar", async () => {
  preview
    .mockResolvedValueOnce({ data: { pending: pending("NEED", "NEXT_ACTIVITY"), quote: null, items: 0 } })
    .mockResolvedValueOnce({ data: { pending: pending("NEXT_ACTIVITY"), quote: null, items: 0 } });
  complete.mockResolvedValue({ error: "Faltan datos para este cambio de etapa.", pending: pending("NEXT_ACTIVITY") });
  const user = userEvent.setup();
  const { onDone } = view();
  await user.type(await screen.findByLabelText("Necesidad del cliente"), "Tienda en línea");
  await user.click(screen.getByRole("button", { name: "Guardar y continuar" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Faltan datos para este cambio de etapa."));
  const form = complete.mock.calls[0]?.[3] as FormData;
  expect(form.get("need")).toBe("Tienda en línea");
  await waitFor(() => expect(screen.queryByLabelText("Necesidad del cliente")).toBeNull());
  expect(screen.getByText("Falta NEXT_ACTIVITY.")).toBeInTheDocument();
  expect(onDone).not.toHaveBeenCalled();
});

test("con pendientes recomienda completar la ficha y enlaza a ella", async () => {
  preview.mockResolvedValue({ data: { pending: pending("NEED"), quote: null, items: 0 } });
  view();
  expect(await screen.findByText(/Recomendación: mantén completa la ficha/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Abrir la ficha" })).toHaveAttribute("href", "/pipeline/d1");
  expect(screen.getByRole("button", { name: "Guardar y continuar" })).toBeInTheDocument();
});

test("lo que solo se completa en la ficha guarda lo llenado y lleva a la ficha sin intentar mover", async () => {
  preview.mockResolvedValue({ data: { pending: pending("NEED", "PROPOSAL_SENT", "ACCEPTANCE", "FINAL_AMOUNT"), quote: null, items: 0 } });
  vi.mocked(saveTransitionAction).mockResolvedValue({ done: true });
  const user = userEvent.setup();
  const { onCancel } = view("WON", "Ganado");
  expect(await screen.findByText(/Los productos y las propuestas se registran en la ficha/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Vigente hasta")).toBeNull();
  expect(screen.queryByLabelText("Evidencia de aceptación")).toBeNull();
  await user.type(screen.getByLabelText("Necesidad del cliente"), "Tienda en línea");
  await user.click(screen.getByRole("button", { name: "Guardar e ir a la ficha" }));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/pipeline/d1"));
  expect((vi.mocked(saveTransitionAction).mock.calls[0]?.[2] as FormData).get("need")).toBe("Tienda en línea");
  expect(onCancel).toHaveBeenCalled();
  expect(complete).not.toHaveBeenCalled();
});

test("si guardar falla, el error se muestra y no navega", async () => {
  push.mockClear();
  preview.mockResolvedValue({ data: { pending: pending("PROPOSAL_SENT"), quote: null, items: 0 } });
  vi.mocked(saveTransitionAction).mockResolvedValue({ error: "Ingresa hasta cuándo es válida la propuesta." });
  const user = userEvent.setup();
  view("s3", "Propuesta");
  await user.click(await screen.findByRole("button", { name: "Guardar e ir a la ficha" }));
  expect(await screen.findByText("Ingresa hasta cuándo es válida la propuesta.")).toBeInTheDocument();
  expect(push).not.toHaveBeenCalled();
});

test("rechazar avisa que invalida el proceso y ofrece solo los motivos del rechazo", async () => {
  preview.mockResolvedValue({ data: { pending: pending("REJECTION_REASON"), quote: null, items: 0 } });
  view("REJECTED", "Rechazado");
  const select = await screen.findByLabelText("Motivo del rechazo");
  expect(screen.getByText(/Se invalidará el proceso/)).toBeInTheDocument();
  expect(within(select).getByRole("option", { name: "Cliente solicita no ser contactado" })).toBeInTheDocument();
  expect(within(select).queryByRole("option", { name: "Competencia" })).toBeNull();
});

test("perder ofrece un seguimiento opcional en tres meses", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-25T15:00:00.000Z"));
  preview.mockResolvedValue({ data: { pending: pending("LOSS_REASON"), quote: null, items: 0 } });
  view("LOST", "Perdido");
  const select = await screen.findByLabelText("Motivo de la pérdida");
  expect(within(select).getByRole("option", { name: "Necesidad aplazada" })).toBeInTheDocument();
  expect(within(select).queryByRole("option", { name: "Riesgo comercial" })).toBeNull();
  expect(screen.getByRole("group", { name: "Seguimiento (opcional)" })).toBeInTheDocument();
  expect(screen.getByLabelText("Asunto del seguimiento")).not.toBeRequired();
  expect(screen.getByLabelText("Programado para")).toHaveValue("2027-01-23");
  vi.useRealTimers();
});

test("con productos y una propuesta enviada, se registran y aceptan en el mismo modal", async () => {
  preview.mockResolvedValue({
    data: { pending: pending("PROPOSAL_SENT", "ACCEPTANCE", "CLOSED_AT"), quote: { id: "q1", number: "COT-000001", status: "SENT" }, items: 2 },
  });
  complete.mockResolvedValue({ done: true });
  const user = userEvent.setup();
  view("WON", "Ganado");
  expect(await screen.findByLabelText("Vigente hasta")).toHaveAttribute("type", "date");
  await user.type(screen.getByLabelText("Evidencia de aceptación"), "Orden de compra 55");
  expect(screen.getByLabelText("Fecha real de cierre")).toHaveValue(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date()),
  );
  await user.click(screen.getByRole("button", { name: "Guardar y continuar" }));
  const form = complete.mock.calls[0]?.[3] as FormData;
  expect([form.get("quoteId"), form.get("acceptanceNote")]).toEqual(["q1", "Orden de compra 55"]);
});

test("perder pide motivo y detalle; un error del API se muestra y no cierra", async () => {
  preview.mockResolvedValueOnce({ data: { pending: pending("LOSS_REASON"), quote: null, items: 0 } });
  view("LOST", "Perdido");
  expect(await screen.findByLabelText("Motivo de la pérdida")).toHaveClass("select-control");
  expect(screen.getByLabelText("Detalle")).toBeInTheDocument();

  preview.mockResolvedValueOnce({ error: "Solo un administrador puede reversar o modificar un negocio cerrado." });
  const { onDone, onCancel } = view("REOPEN", "Abierto");
  expect(await screen.findByText(/Solo un administrador/)).toBeInTheDocument();
  await userEvent.setup().click(screen.getAllByRole("button", { name: "Cancelar" }).at(-1)!);
  expect(onCancel).toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
});

test("P4, P8 y P9: ganar pide viabilidad y al final el pago; perder agrupa los motivos menos probables", async () => {
  preview.mockResolvedValue({ data: { pending: pending("VIABILITY", "CLOSED_AT", "PAYMENT_CONFIRMED"), quote: null, items: 1 } });
  complete.mockResolvedValue({ done: true });
  const user = userEvent.setup();
  view("WON", "Ganado");
  const pago = await screen.findByLabelText(/¿Se comprobó el pago\?/);
  const items = screen.getAllByRole("listitem");
  expect(within(items.at(-1)!).getByLabelText(/¿Se comprobó el pago\?/)).toBe(pago);
  expect(within(pago).getAllByRole("option").map((o) => o.textContent)).toEqual(["Selecciona una opción", "Sí", "No"]);
  await user.selectOptions(screen.getByLabelText(/¿El negocio es viable\?/), "yes");
  await user.type(screen.getByLabelText(/Evidencia de viabilidad/), "Orden de compra firmada");
  await user.selectOptions(pago, "yes");
  await user.click(screen.getByRole("button", { name: "Guardar y continuar" }));
  await waitFor(() => expect(complete).toHaveBeenCalled());
  const form = complete.mock.calls.at(-1)![3];
  expect([form.get("viable"), form.get("viabilityNote"), form.get("paymentConfirmed")]).toEqual([
    "yes",
    "Orden de compra firmada",
    "yes",
  ]);
});

test("P9: el motivo de pérdida muestra primero los cinco más probables y el resto en «Otros motivos»", async () => {
  preview.mockResolvedValue({ data: { pending: pending("LOSS_REASON"), quote: null, items: 0 } });
  view("LOST", "Perdido");
  const motivo = await screen.findByLabelText(/Motivo de la pérdida/);
  const frecuentes = [...motivo.children].filter((child) => child.tagName === "OPTION").map((o) => o.textContent);
  expect(frecuentes).toEqual([
    "Selecciona una opción",
    "No realizó el pago",
    "Falta de presupuesto",
    "Falta de respuesta",
    "Competencia",
    "Otro",
  ]);
  const grupo = within(motivo).getByRole("group", { name: "Otros motivos" });
  expect(within(grupo).getAllByRole("option")).toHaveLength(4);
});

test("CRM-105: si el API bloquea el cierre por falta de aprobación, lo dice y no deja confirmar", async () => {
  preview.mockResolvedValue({
    data: { pending: [], quote: null, items: 2, blocked: "Requiere aprobación del administrador antes de cerrar como ganado." },
  });
  view("WON", "Ganado");
  expect(await screen.findByRole("alert")).toHaveTextContent("Requiere aprobación del administrador antes de cerrar como ganado.");
  expect(screen.getByRole("link", { name: "Abrir la ficha" })).toHaveAttribute("href", "/pipeline/d1");
  expect(screen.queryByRole("button", { name: "Guardar y continuar" })).toBeNull();
});
