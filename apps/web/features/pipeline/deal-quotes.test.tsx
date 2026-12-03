import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { acceptQuoteAction, createQuoteAction, decideWinAction, requestWinApprovalAction } from "./actions";
import { baseDeal } from "./deal-fixture";
import { DealQuotes } from "./deal-quotes";
import type { Quote } from "./types";

vi.mock("./actions", () => ({
  createQuoteAction: vi.fn(),
  acceptQuoteAction: vi.fn(),
  decideWinAction: vi.fn(),
  requestWinApprovalAction: vi.fn(),
}));
const quote = (overrides: Partial<Quote> = {}): Quote => ({
  id: "q1",
  number: "COT-000001",
  status: "SENT",
  subtotal: "120.00",
  tax: "15.00",
  total: "135.00",
  createdAt: "2026-10-18T12:00:00.000Z",
  sentAt: "2026-10-18T00:00:00.000Z",
  validUntil: "2026-11-30T00:00:00.000Z",
  acceptedAt: null,
  acceptanceNote: null,
  ...overrides,
});

test("registra la propuesta con su vigencia y fecha de envío", async () => {
  vi.mocked(createQuoteAction).mockResolvedValue({});
  const user = userEvent.setup();
  render(<DealQuotes deal={baseDeal} locked={false} />);
  expect(screen.getByText(/Aún no hay cotizaciones/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Preparar cotización" }));
  await user.type(screen.getByLabelText("Vigente hasta"), "2026-11-30");
  await user.click(
    screen.getByRole("button", { name: "Registrar como enviada" }),
  );
  const form = vi.mocked(createQuoteAction).mock.calls[0]?.[1] as FormData;
  expect(form.get("validUntil")).toBe("2026-11-30");
  expect(form.get("sentAt")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent(
      "El CRM no generó ni envió un documento.",
    ),
  );
});

test("el aviso de registro espera a que la ficha traiga la versión nueva", async () => {
  const created = quote({ id: "q2", number: "COT-000002", version: 2 });
  // El API responde la ficha completa; Next entrega la página revalidada después del resultado.
  vi.mocked(createQuoteAction).mockResolvedValue({ data: { ...baseDeal, quotes: [created] } } as never);
  const user = userEvent.setup();
  const { rerender } = render(<DealQuotes deal={baseDeal} locked={false} />);
  await user.click(screen.getByRole("button", { name: "Preparar cotización" }));
  await user.type(screen.getByLabelText("Vigente hasta"), "2026-11-30");
  const submit = screen.getByRole("button", { name: "Registrar como enviada" });
  await user.click(submit);
  await waitFor(() => expect(createQuoteAction).toHaveBeenCalled());
  expect(screen.queryByText(/Registro guardado/)).toBeNull();
  expect(submit).toHaveAttribute("aria-busy", "true");
  rerender(<DealQuotes deal={{ ...baseDeal, quotes: [created] }} locked={false} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Registro guardado."));
  expect(screen.getByText("COT-000002 · v2")).toBeInTheDocument();
});

test("la propuesta enviada se marca como aceptada con su evidencia", async () => {
  vi.mocked(acceptQuoteAction).mockResolvedValue({});
  const user = userEvent.setup();
  render(
    <DealQuotes deal={{ ...baseDeal, quotes: [quote()] }} locked={false} />,
  );
  expect(screen.getByText("COT-000001")).toBeInTheDocument();
  expect(screen.getAllByText("Enviada").length).toBeGreaterThan(0);
  expect(screen.getAllByText(/135,00/).length).toBeGreaterThan(0);
  await user.click(screen.getByRole("button", { name: "Registrar aceptación" }));
  await user.type(
    screen.getByLabelText("Evidencia de aceptación"),
    "Orden de compra 55",
  );
  await user.click(screen.getByRole("button", { name: "Marcar aceptada" }));
  expect(vi.mocked(acceptQuoteAction).mock.calls[0]?.slice(0, 2)).toEqual([
    "d1",
    "q1",
  ]);
  const form = vi.mocked(acceptQuoteAction).mock.calls[0]?.[2] as FormData;
  expect(form.get("acceptanceNote")).toBe("Orden de compra 55");
});

test("un error del API se muestra junto al formulario", async () => {
  vi.mocked(createQuoteAction).mockResolvedValue({
    error: "Agrega sus productos antes de registrar la propuesta.",
  });
  const user = userEvent.setup();
  render(<DealQuotes deal={baseDeal} locked={false} />);
  await user.click(screen.getByRole("button", { name: "Preparar cotización" }));
  await user.type(screen.getByLabelText("Vigente hasta"), "2026-11-30");
  await user.click(
    screen.getByRole("button", { name: "Registrar como enviada" }),
  );
  const alerts = await screen.findAllByRole("alert");
  expect(alerts.some((alert) => alert.textContent?.includes("Agrega sus productos"))).toBe(true);
});

test("cada propuesta muestra la copia de sus productos; las anteriores, que no tienen detalle", async () => {
  const user = userEvent.setup();
  render(
    <DealQuotes
      deal={{
        ...baseDeal,
        quotes: [
          quote({
            version: 2,
            items: [
              {
                description: "Vinos",
                quantity: "2",
                unitPrice: "100",
                taxRate: 15,
                discountRate: 10,
              },
            ],
          }),
          quote({
            id: "q0",
            number: "COT-000000",
            status: "SUPERSEDED",
            items: [],
          }),
        ],
      }}
      locked={false}
    />,
  );
  await user.click(screen.getByText("Productos de COT-000001"));
  const line = screen.getByText("2 × Vinos").closest("li")!;
  expect(line).toHaveTextContent(/100,00 c\/u · descuento 10 % · IVA 15 %/);
  expect(line).toHaveTextContent(/180,00/);
  expect(
    screen.getByText("Registrada sin detalle de productos."),
  ).toBeInTheDocument();
  // Solo la versión con copia de productos enlaza a su documento PDF.
  expect(screen.getByRole("link", { name: "Ver PDF de COT-000001" })).toHaveAttribute("href", "/cotizaciones/" + quote().id);
  expect(screen.queryByRole("link", { name: "Ver PDF de COT-000000" })).toBeNull();
});

test("bloquea registrar si hay cambios sin guardar o falta un cliente identificable", () => {
  const { rerender } = render(
    <DealQuotes deal={baseDeal} locked={false} hasUnsavedItems />,
  );
  expect(
    screen.getByText(
      "Guarda las líneas editadas antes de registrar esta versión.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Preparar cotización" }),
  ).toBeDisabled();
  rerender(<DealQuotes deal={{ ...baseDeal, company: null }} locked={false} />);
  expect(
    screen.getByText(
      "Asocia un contacto o empresa con nombre antes de registrar la cotización.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Preparar cotización" }),
  ).toBeDisabled();
});

test("una versión existente se conserva y la acción invita a crear otra versión", () => {
  render(
    <DealQuotes
      deal={{ ...baseDeal, quotes: [quote({ version: 1 })] }}
      locked={false}
    />,
  );
  expect(screen.getByText(/COT-000001 · v1/)).toBeInTheDocument();
  expect(
    screen.getByText(/Las versiones registradas conservan su contenido/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Registrar nueva versión" }),
  ).toBeInTheDocument();
});

test("sin productos no ofrece registrar y un cerrado muestra las propuestas sin acciones", () => {
  const { unmount } = render(
    <DealQuotes deal={{ ...baseDeal, items: [] }} locked={false} />,
  );
  expect(
    screen.getByText("Agrega al menos una línea para preparar la cotización."),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Preparar cotización" }),
  ).toBeDisabled();
  unmount();
  render(
    <DealQuotes
      deal={{
        ...baseDeal,
        status: "WON",
        quotes: [
          quote({
            status: "ACCEPTED",
            acceptedAt: "2026-10-19T00:00:00.000Z",
            acceptanceNote: "Orden 55",
          }),
          quote({ id: "q0", number: "COT-000000", status: "SUPERSEDED" }),
        ],
      }}
      locked
    />,
  );
  expect(
    screen.getByText("Orden 55"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("COT-000000"),
  ).toBeInTheDocument();
  expect(screen.getByText("Desactualizada")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

const accepted = (overrides: Partial<Quote>) => ({ ...baseDeal, quotes: [quote({ status: "ACCEPTED", ...overrides })] });

test("CRM-105: el vendedor ve el motivo de la observación y vuelve a solicitar; un error queda a la vista", async () => {
  vi.mocked(requestWinApprovalAction).mockResolvedValueOnce({ error: "Sin conexión." }).mockResolvedValueOnce({});
  const user = userEvent.setup();
  render(<DealQuotes deal={accepted({ approvalStatus: "REJECTED", approvalNote: "Falta el RUC" })} locked={false} />);
  expect(screen.getByText("Cierre observado")).toBeInTheDocument();
  expect(screen.getByText("Falta el RUC")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Observar" })).toBeNull();
  const request = screen.getByRole("button", { name: "Solicitar aprobación de cierre" });
  await user.click(request);
  expect((await screen.findAllByText("Sin conexión.")).some((alert) => !alert.closest("dialog"))).toBe(true);
  await user.click(request);
  expect(requestWinApprovalAction).toHaveBeenLastCalledWith("d1", "q1");
  expect(await screen.findByText(/Aprobación solicitada/)).toBeInTheDocument();
});

test("CRM-105: el ADMIN observa con motivo o aprueba con nota; aprobada muestra quién y ya no se pide", async () => {
  vi.mocked(decideWinAction).mockResolvedValue({});
  const user = userEvent.setup();
  const { rerender } = render(<DealQuotes deal={accepted({ approvalStatus: "PENDING_APPROVAL" })} locked={false} isAdmin />);
  await user.click(screen.getByRole("button", { name: "Observar" }));
  await user.type(screen.getByLabelText("Motivo de la observación"), "Falta el RUC");
  await user.click(screen.getByRole("button", { name: "Enviar observación" }));
  await waitFor(() => expect(decideWinAction).toHaveBeenCalledWith("d1", "q1", "reject", expect.any(FormData)));
  expect(vi.mocked(decideWinAction).mock.calls[0]?.[3].get("approvalNote")).toBe("Falta el RUC");
  expect(await screen.findByText(/Observación registrada/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Correcto, aprobar" }));
  expect(screen.getByLabelText("Nota (opcional)")).toHaveValue("");

  const approvedBy = { id: "a1", name: "Eduardo" };
  rerender(<DealQuotes deal={accepted({ approvalStatus: "APPROVED", approvedBy, approvedAt: "2026-10-20T15:00:00.000Z" })} locked={false} />);
  expect(screen.getByText(/^Aprobada por Eduardo el 20 oct/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Solicitar aprobación de cierre" })).toBeNull();
});

test("CRM-105: un negocio cerrado conserva el dato pero no ofrece decidir", () => {
  render(<DealQuotes deal={accepted({ approvalStatus: "PENDING_APPROVAL" })} locked isAdmin />);
  expect(screen.queryByRole("button", { name: "Correcto, aprobar" })).toBeNull();
});
