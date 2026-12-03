"use client";
import { useEffect, useRef, useState, useTransition, type FormEvent, type RefObject } from "react";
import Link from "next/link";
import { BadgeCheck, FileDown, FilePlus2, FileText, MessageSquareWarning, Send, X } from "lucide-react";
import { Field } from "@/components/form/form-field";
import { FormDialog } from "@/components/form/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { APROBACION_CIERRE, ESTADO_COTIZACION } from "@/content/catalogos";
import { NEGOCIO } from "@/content/pipeline";
import { formatDate, formatDay, formatMoney } from "@/lib/format";
import { APPROVAL_TONE, quoteTone } from "../quotes/quote-tone";
import { acceptQuoteAction, createQuoteAction, decideWinAction, requestWinApprovalAction } from "./actions";
import { todayEcuador } from "./deal-validation";
import { itemTotals, lineTotal } from "./item-totals";
import type { DealDetail, Quote } from "./types";

const texto = NEGOCIO.propuestas;
const cierre = NEGOCIO.aprobacion;
type Result = { error?: string; data?: unknown };
type Waiting = { key: string; message: string; dialog: RefObject<HTMLDialogElement | null> };
/** Huella de las propuestas: cambia al registrar una versión, al aceptarla o al decidir su aprobación. */
const quotesKey = (quotes: readonly Pick<Quote, "id" | "status" | "approvalStatus">[]) =>
  quotes.map((quote) => quote.id + ":" + quote.status + ":" + (quote.approvalStatus ?? "")).join();

/** Historial compacto; aceptación y creación de versión se abren en formularios separados. */
export function DealQuotes({
  deal,
  locked,
  hasUnsavedItems = false,
  isAdmin = false,
}: Readonly<{ deal: DealDetail; locked: boolean; hasUnsavedItems?: boolean; isAdmin?: boolean }>) {
  const [feedback, setFeedback] = useState<{ tone: "error" | "success"; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const requestKey = useRef<string | null>(null);
  const createDialog = useRef<HTMLDialogElement>(null);
  const acceptDialog = useRef<HTMLDialogElement>(null);
  const decideDialog = useRef<HTMLDialogElement>(null);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const sent = deal.quotes.find((quote) => quote.status === "SENT");
  // CRM-105: la aprobación solo decide algo mientras el negocio sigue abierto.
  const accepted = locked ? undefined : deal.quotes.find((quote) => quote.status === "ACCEPTED");
  const approval = accepted?.approvalStatus;
  const openDecision = (next: "approve" | "reject") => {
    setFeedback(null);
    setDecision(next);
    decideDialog.current?.showModal();
  };
  const previewItems = deal.items.map((item) => ({ ...item, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice) }));
  const totals = itemTotals(previewItems);
  const customerName = deal.company?.name.trim() || [deal.contact?.firstName, deal.contact?.lastName].filter(Boolean).join(" ").trim();
  const canPrepare = Boolean(customerName) && deal.items.length > 0 && !hasUnsavedItems;
  const today = todayEcuador();
  // Next entrega el resultado de la acción antes que la página revalidada: el aviso y el cierre del
  // diálogo esperan a que la ficha ya traiga las propuestas que respondió el API.
  const currentKey = quotesKey(deal.quotes);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const busy = pending || waiting !== null;
  useEffect(() => {
    if (waiting?.key !== currentKey) return;
    waiting.dialog.current?.close();
    setFeedback({ tone: "success", message: waiting.message });
    setWaiting(null);
  }, [currentKey, waiting]);

  const run = (
    action: (form: FormData) => Promise<Result>,
    success: string,
    dialog: RefObject<HTMLDialogElement | null>,
    idempotent = false,
  ) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (idempotent) {
      requestKey.current ??= crypto.randomUUID();
      form.set("requestKey", requestKey.current);
    }
    startTransition(async () => {
      setFeedback(null);
      const result = await action(form);
      if (result.error) return setFeedback({ tone: "error", message: result.error });
      if (idempotent) requestKey.current = null;
      // Sin ficha en la respuesta no hay nada que esperar: la huella actual cierra de inmediato.
      const quotes = (result.data as { quotes?: Quote[] } | undefined)?.quotes;
      setWaiting({ key: quotes ? quotesKey(quotes) : currentKey, message: success, dialog });
    });
  };

  const decisionText =
    decision === "reject"
      ? { title: cierre.observarTitulo, help: cierre.observarAyuda, label: cierre.motivo, submit: cierre.confirmarObservar, done: cierre.observada }
      : { title: cierre.aprobarTitulo, help: cierre.aprobarAyuda, label: cierre.notaOpcional, submit: cierre.aprobar, done: cierre.aprobada };
  const day = (value?: string | null) => value ? formatDay(value) : "—";
  const quoteLineTotal = (line: { quantity: string; unitPrice: string; taxRate: number; discountRate?: number }) =>
    lineTotal({ ...line, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) });

  return (
    <>
      <Card className="contact-related deal-quotes">
        <div className="deal-section-heading">
          <h3><FileText aria-hidden />{texto.titulo}<Badge tone="blue">{deal.quotes.length}</Badge></h3>
          {!locked && (
            <Button type="button" variant="secondary" disabled={!canPrepare} onClick={() => createDialog.current?.showModal()}>
              <FilePlus2 aria-hidden />{deal.quotes.length ? texto.crearVersion : texto.preparar}
            </Button>
          )}
        </div>
        {feedback?.tone === "success" && <Alert tone="success">{feedback.message}</Alert>}
        {hasUnsavedItems && <Alert tone="note">{texto.cambiosPendientes}</Alert>}
        {!locked && !customerName && <Alert tone="error">{texto.sinCliente}</Alert>}
        {deal.quotes.length ? (
          <div className="quote-history-list">
            {deal.quotes.map((quote) => (
              <article className="quote-history-card" key={quote.id}>
                <header className="quote-history-head">
                  <div className="quote-history-title">
                    <strong>{quote.number}{quote.version ? ` · v${quote.version}` : ""}</strong>
                    <Badge tone={quoteTone(quote.status)}>
                      {ESTADO_COTIZACION[quote.status]}
                    </Badge>
                    {quote.status === "ACCEPTED" && quote.approvalStatus && (
                      <Badge tone={APPROVAL_TONE[quote.approvalStatus]}>{APROBACION_CIERRE[quote.approvalStatus]}</Badge>
                    )}
                  </div>
                  <b className="quote-history-total">{formatMoney(quote.total)}</b>
                </header>
                {quote.items?.length ? (
                  <Link className="quote-history-pdf" href={`/cotizaciones/${quote.id}`}>
                    <FileDown aria-hidden />{texto.verPdf(quote.number)}
                  </Link>
                ) : null}
                <dl className="quote-history-meta">
                  <div><dt>{texto.enviada}</dt><dd>{day(quote.sentAt)}</dd></div>
                  <div><dt>{texto.vigencia}</dt><dd>{day(quote.validUntil)}</dd></div>
                  {quote.acceptedAt && <div><dt>{texto.aceptada}</dt><dd>{day(quote.acceptedAt)}</dd></div>}
                </dl>
                {quote.acceptanceNote && <p className="quote-history-evidence"><b>{texto.evidencia}:</b> {quote.acceptanceNote}</p>}
                {quote.status === "ACCEPTED" && quote.approvedAt && (
                  <p className="quote-history-evidence">{cierre.aprobadaPor(quote.approvedBy?.name ?? cierre.sinAutor, formatDate(quote.approvedAt))}</p>
                )}
                {quote.status === "ACCEPTED" && quote.approvalNote && (
                  <p className="quote-history-evidence">
                    <b>{quote.approvalStatus === "REJECTED" ? cierre.motivo : cierre.nota}:</b> {quote.approvalNote}
                  </p>
                )}
                {quote.items?.length ? (
                  <details className="quote-history-lines">
                    <summary>{texto.productos(quote.number)}</summary>
                    <ul>
                      {quote.items.map((line, index) => (
                        <li key={index}>
                          <span>{texto.linea(line.quantity, line.description)}</span>
                          <small>{texto.lineaPrecio(formatMoney(line.unitPrice), line.taxRate, line.discountRate ?? 0)}</small>
                          <b>{formatMoney(quoteLineTotal(line))}</b>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <span className="field-hint">{texto.sinDetalle}</span>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="deal-items-empty">{texto.vacio}</p>
        )}
        {deal.quotes.length > 0 && (
          <p className="quote-version-note"><FileText aria-hidden />{texto.versionInmutable}</p>
        )}
        {!locked && deal.items.length === 0 && <p className="field-hint">{texto.sinProductos}</p>}
        {!locked && sent && (
          <div className="quote-next-action">
            <div>
              <span className="field-hint">{texto.aceptacionPendiente}</span>
              <strong>{texto.aceptarTitulo(sent.number)}</strong>
            </div>
            <Button type="button" variant="secondary" onClick={() => acceptDialog.current?.showModal()}>
              <BadgeCheck aria-hidden />{texto.registrarAceptacion}
            </Button>
          </div>
        )}
        {accepted && (
          <div className="quote-next-action">
            <div>
              <span className="field-hint">{cierre.titulo(accepted.number)}</span>
              <strong>{cierre.ayuda[approval ?? "SIN_PEDIR"]}</strong>
              {/* Solicitar no abre diálogo: su error se ve aquí. */}
              {!isAdmin && feedback?.tone === "error" && <Alert tone="error">{feedback.message}</Alert>}
            </div>
            {approval === "PENDING_APPROVAL" && isAdmin && (
              <div className="row-actions">
                <Button type="button" variant="secondary" disabled={busy} onClick={() => openDecision("reject")}>
                  <MessageSquareWarning aria-hidden />{cierre.observar}
                </Button>
                <Button type="button" disabled={busy} onClick={() => openDecision("approve")}>
                  <BadgeCheck aria-hidden />{cierre.aprobar}
                </Button>
              </div>
            )}
            {approval !== "PENDING_APPROVAL" && approval !== "APPROVED" && !isAdmin && (
              <form onSubmit={run(() => requestWinApprovalAction(deal.id, accepted.id), cierre.solicitada, decideDialog)}>
                <Button type="submit" variant="secondary" loading={busy}>
                  <Send aria-hidden />{cierre.solicitar}
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>

      <FormDialog dialogRef={createDialog} label={texto.dialogoTitulo} closeLabel={texto.cerrarDialogo}>
        <form
          className="deal-modal-form"
          noValidate
          aria-busy={busy}
          onSubmit={run((form) => createQuoteAction(deal.id, form), texto.registrada, createDialog, true)}
        >
          <header className="deal-dialog-header">
            <span className="field-hint">{texto.titulo}</span>
            <h2>{texto.dialogoTitulo}</h2>
            <p>{texto.dialogoAyuda}</p>
          </header>
          {feedback?.tone === "error" && <Alert tone="error">{feedback.message}</Alert>}
          <section className="quote-preview" aria-label={texto.resumen}>
            <h3>{texto.resumen}</h3>
            <p><b>{texto.cliente}:</b> {customerName}</p>
            {deal.company?.taxId && <p><b>RUC:</b> {deal.company.taxId}</p>}
            <ul>
              {previewItems.map((item) => (
                <li key={item.id}>
                  <span>{texto.linea(String(item.quantity), item.description)}</span>
                  <small>{texto.lineaPrecio(formatMoney(item.unitPrice), item.taxRate, item.discountRate ?? 0)}</small>
                  <b>{formatMoney(lineTotal(item))}</b>
                </li>
              ))}
            </ul>
            <dl className="deal-totals quote-preview-totals">
              <dt>{texto.subtotalVista}</dt><dd>{formatMoney(totals.subtotal)}</dd>
              <dt>{texto.impuestoVista}</dt><dd>{formatMoney(totals.tax)}</dd>
              <dt>{texto.total}</dt><dd className="deal-total">{formatMoney(totals.total)}</dd>
            </dl>
          </section>
          <div className="deal-modal-fields">
            <Field id="quote-validUntil" label={texto.vigenteHasta} required icon="fecha">
              <Input id="quote-validUntil" name="validUntil" type="date" min={today} required />
            </Field>
            <Field id="quote-sentAt" label={texto.enviadaEl} icon="fecha">
              <Input id="quote-sentAt" name="sentAt" type="date" max={today} defaultValue={today} />
            </Field>
          </div>
          <div className="deal-dialog-actions">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => createDialog.current?.close()}>
              <X aria-hidden />{texto.cancelar}
            </Button>
            <Button type="submit" loading={busy} disabled={!canPrepare}>
              <Send aria-hidden />{texto.registrar}
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog dialogRef={acceptDialog} label={texto.aceptarTitulo(sent?.number ?? "")} closeLabel={texto.cerrarDialogo}>
        {sent && (
          <form
            className="deal-modal-form"
            noValidate
            aria-busy={busy}
            onSubmit={run((form) => acceptQuoteAction(deal.id, sent.id, form), texto.aceptadaOk, acceptDialog)}
          >
            <header className="deal-dialog-header">
              <span className="field-hint">{texto.titulo}</span>
              <h2>{texto.aceptarTitulo(sent.number)}</h2>
              <p>{texto.aceptacionAyuda}</p>
            </header>
            {feedback?.tone === "error" && <Alert tone="error">{feedback.message}</Alert>}
            <div className="deal-modal-fields">
              <Field id="quote-acceptedAt" label={texto.aceptadaEl} required icon="fecha">
                <Input id="quote-acceptedAt" name="acceptedAt" type="date" max={today} defaultValue={today} required />
              </Field>
              <Field id="quote-acceptanceNote" label={texto.evidenciaLabel} required icon="evidencia">
                <textarea id="quote-acceptanceNote" name="acceptanceNote" className="input deal-textarea" maxLength={500} required />
              </Field>
            </div>
            <div className="deal-dialog-actions">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => acceptDialog.current?.close()}>
                <X aria-hidden />{texto.cancelar}
              </Button>
              <Button type="submit" loading={busy}><BadgeCheck aria-hidden />{texto.aceptar}</Button>
            </div>
          </form>
        )}
      </FormDialog>

      {accepted && isAdmin && (
        <FormDialog dialogRef={decideDialog} label={decisionText.title(accepted.number)} closeLabel={texto.cerrarDialogo}>
          <form
            key={decision}
            className="deal-modal-form"
            noValidate
            aria-busy={busy}
            onSubmit={run((form) => decideWinAction(deal.id, accepted.id, decision, form), decisionText.done, decideDialog)}
          >
            <header className="deal-dialog-header">
              <span className="field-hint">{texto.titulo}</span>
              <h2>{decisionText.title(accepted.number)}</h2>
              <p>{decisionText.help}</p>
            </header>
            {feedback?.tone === "error" && <Alert tone="error">{feedback.message}</Alert>}
            <div className="deal-modal-fields">
              <Field id="quote-approvalNote" label={decisionText.label} required={decision === "reject"} icon="texto">
                <textarea id="quote-approvalNote" name="approvalNote" className="input deal-textarea" maxLength={500} required={decision === "reject"} />
              </Field>
            </div>
            <div className="deal-dialog-actions">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => decideDialog.current?.close()}>
                <X aria-hidden />{texto.cancelar}
              </Button>
              <Button type="submit" loading={busy}>
                {decision === "reject" ? <MessageSquareWarning aria-hidden /> : <BadgeCheck aria-hidden />}
                {decisionText.submit}
              </Button>
            </div>
          </form>
        </FormDialog>
      )}
    </>
  );
}
