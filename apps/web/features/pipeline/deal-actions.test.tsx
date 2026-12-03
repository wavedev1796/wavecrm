import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { completeTransitionAction } from "./actions";
import { previewTransition } from "./transition-preview";
import { DealActions } from "./deal-actions";
import { baseDeal } from "./deal-fixture";
import type { DealDetail } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({
  completeTransitionAction: vi.fn(),
  saveTransitionAction: vi.fn(),
  saveDeal: vi.fn(),
}));
vi.mock("./transition-preview", () => ({ previewTransition: vi.fn() }));
const preview = vi.mocked(previewTransition);
const complete = vi.mocked(completeTransitionAction);
const view = (deal: DealDetail, canReopen = false) =>
  render(<DealActions deal={deal} pipelines={[]} contacts={[]} companies={[]} users={[]} canReopen={canReopen} />);
const asks = (...codes: string[]) =>
  preview.mockResolvedValue({
    data: { pending: codes.map((code) => ({ code, message: "Falta " + code + "." })) as never, quote: null, items: 2 },
  });

test("ganar abre el modal de transición hacia Ganado y pide la fecha real de cierre", async () => {
  asks("CLOSED_AT");
  const user = userEvent.setup();
  view(baseDeal);
  await user.click(screen.getByRole("button", { name: "Ganar" }));
  const dialog = screen.getByRole("dialog", { name: "Ganar negocio" });
  expect(await within(dialog).findByLabelText("Fecha real de cierre")).toBeInTheDocument();
  expect(preview).toHaveBeenCalledWith("d1", "WON");
});

test("la fecha de cierre propuesta es el día de Ecuador aunque en UTC ya sea el siguiente", async () => {
  asks("CLOSED_AT");
  // 03:00 UTC del 6 de octubre son las 22:00 del 5 en Ecuador.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-06T03:00:00Z") });
  try {
    view(baseDeal);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole("button", { name: "Ganar" }));
    const date = await within(screen.getByRole("dialog", { name: "Ganar negocio" })).findByLabelText("Fecha real de cierre");
    expect(date).toHaveValue("2026-10-05");
    expect(date).toHaveAttribute("max", "2026-10-05");
  } finally {
    vi.useRealTimers();
  }
});

test("perder abre el mismo modal hacia Perdido", async () => {
  asks("LOSS_REASON");
  const user = userEvent.setup();
  view(baseDeal);
  await user.click(screen.getByRole("button", { name: "Perder" }));
  const dialog = screen.getByRole("dialog", { name: "Perder negocio" });
  expect(await within(dialog).findByLabelText("Motivo de la pérdida")).toBeInTheDocument();
  expect(preview).toHaveBeenCalledWith("d1", "LOST");
});

test("rechazar se ofrece en abiertos y perdidos, no en ganados ni rechazados", async () => {
  asks("REJECTION_REASON");
  const user = userEvent.setup();
  const { unmount } = view({ ...baseDeal, status: "LOST" });
  expect(screen.queryByRole("button", { name: "Ganar" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Enmendar" }));
  const dialog = screen.getByRole("dialog", { name: "Enmendar negocio" });
  expect(await within(dialog).findByLabelText("Motivo del rechazo")).toBeInTheDocument();
  expect(preview).toHaveBeenCalledWith("d1", "REJECTED");
  unmount();
  for (const status of ["WON", "REJECTED"] as const) {
    const { unmount: drop } = view({ ...baseDeal, status });
    expect(screen.queryByRole("button", { name: "Enmendar" })).toBeNull();
    drop();
  }
});

test("reabrir solo aparece para un ADMIN y pide el motivo", async () => {
  const won = { ...baseDeal, status: "WON" as const };
  const { unmount } = view(won);
  expect(screen.queryByRole("button", { name: "Reversar" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Ganar" })).toBeNull();
  unmount();
  asks("REASON");
  const user = userEvent.setup();
  view(won, true);
  await user.click(screen.getByRole("button", { name: "Reversar" }));
  const dialog = screen.getByRole("dialog", { name: "Reversar negocio" });
  expect(await within(dialog).findByLabelText("Motivo del cambio")).toBeInTheDocument();
  expect(preview).toHaveBeenCalledWith("d1", "REOPEN");
});

test("al completar el cambio avisa y refresca la ficha", async () => {
  preview.mockResolvedValue({ data: { pending: [], quote: null, items: 2 } });
  complete.mockResolvedValue({ done: true });
  const user = userEvent.setup();
  view(baseDeal);
  await user.click(screen.getByRole("button", { name: "Ganar" }));
  await user.click(await screen.findByRole("button", { name: "Guardar y continuar" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Cuenta Andina pasó a Ganado."));
});

const won = { ...baseDeal, status: "WON" as const };
const withHandoff = (status: "SENT" | "AUTHORIZED" | "PENDING" | "FAILED" | "RETURNED", messages: unknown[] = []) => (
  <DealActions deal={won} pipelines={[]} contacts={[]} companies={[]} users={[]} canReopen billingHandoff={{ status, messages }} />
);

test.each(["SENT", "AUTHORIZED", "PENDING"] as const)("con entrega %s, Reversar no aparece y se ve el motivo", (status) => {
  render(withHandoff(status));
  expect(screen.queryByRole("button", { name: "Reversar" })).toBeNull();
  expect(screen.getByText("Esta venta ya tiene factura; anúlala en Wave Billing antes de reversar.")).toBeInTheDocument();
});

test("un FAILED sin respuesta de Billing bloquea Reversar con su propio motivo", () => {
  render(withHandoff("FAILED", ["No se pudo contactar a Wave Billing."]));
  expect(screen.queryByRole("button", { name: "Reversar" })).toBeNull();
  expect(screen.getByText("No se sabe si Wave Billing emitió la factura; usa Reintentar antes de reversar.")).toBeInTheDocument();
});

test.each([["RETURNED", []], ["FAILED", ["RUC inválido"]]] as const)("con entrega %s por otro motivo, Reversar sí aparece", (status, messages) => {
  render(withHandoff(status, [...messages]));
  expect(screen.getByRole("button", { name: "Reversar" })).toBeInTheDocument();
});

test("CRM-105: un VENDEDOR gana solo con la aceptada aprobada; sin aceptada el modal la pide", () => {
  const withQuote = (approvalStatus: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | null): DealDetail => ({
    ...baseDeal,
    quotes: [{ id: "q1", number: "COT-000001", status: "ACCEPTED", approvalStatus, subtotal: "120.00", tax: "15.00", total: "135.00", createdAt: "2026-10-05T12:00:00.000Z" }],
  });
  for (const status of [null, "PENDING_APPROVAL", "REJECTED"] as const) {
    const { unmount } = view(withQuote(status));
    const win = screen.getByRole("button", { name: "Ganar" });
    expect(win).toBeDisabled();
    expect(win).toHaveAccessibleDescription(/Requiere aprobación del administrador antes de cerrar como ganado/);
    unmount();
  }
  for (const [deal, isAdmin] of [[withQuote("APPROVED"), false], [withQuote(null), true], [baseDeal, false]] as const) {
    const { unmount } = view(deal, isAdmin);
    expect(screen.getByRole("button", { name: "Ganar" })).toBeEnabled();
    unmount();
  }
});
