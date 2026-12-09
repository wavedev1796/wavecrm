"use client";
import { useState, useTransition, type FormEvent } from "react";
import { BadgeCheck, Coins, Info, RotateCcw, Send, Trash2, Wallet, WalletCards } from "lucide-react";
import { Field } from "@/components/form/form-field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { invalidProps } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { NEGOCIO } from "@/content/pipeline";
import { formatDay, formatMoney } from "@/lib/format";
import { addPaymentAction, deletePaymentAction } from "./actions";
import { todayEcuador } from "./deal-validation";
import type { DealDetail } from "./types";

const texto = NEGOCIO.abonos;
type Errors = Partial<Record<"amount" | "paidAt" | "note", string>>;

/**
 * Abonos sin comprobante (P6): total a cobrar, abonado y saldo (los calcula el API), la lista y el alta.
 * Borrar es solo de un ADMIN; un rechazado no recibe abonos.
 */
export function DealPayments({ deal, canDelete, canAdd }: Readonly<{ deal: DealDetail; canDelete: boolean; canAdd: boolean }>) {
  const [feedback, setFeedback] = useState<{ tone: "error" | "success"; message: string } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, startTransition] = useTransition();
  const payments = deal.payments ?? [];
  const today = todayEcuador();
  const amountDue = deal.balance?.due ?? deal.value ?? "0";
  const amountPaid = deal.balance?.paid ?? "0";
  const balancePending = deal.balance?.pending ?? deal.value ?? "0";
  const summary = [
    { label: texto.porCobrar, value: amountDue, icon: Wallet, tone: "blue", help: texto.porCobrarAyuda },
    { label: texto.abonado, value: amountPaid, icon: BadgeCheck, tone: "success" },
    { label: texto.saldo, value: balancePending, icon: Coins, tone: "history" },
  ];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    startTransition(async () => {
      setFeedback(null);
      const result = await addPaymentAction(deal.id, form);
      setErrors(result.fieldErrors ?? {});
      if (result.error) setFeedback({ tone: "error", message: result.error });
      else if (!result.fieldErrors) {
        setFeedback({ tone: "success", message: texto.registrado });
        element.reset();
      }
    });
  };
  const remove = (id: string) => {
    if (!window.confirm(texto.confirmarBorrar)) return;
    startTransition(async () => {
      setFeedback(null);
      const result = await deletePaymentAction(deal.id, id);
      setFeedback(result.error ? { tone: "error", message: result.error } : { tone: "success", message: texto.borrado });
    });
  };
  return (
    <div className="deal-payments-page">
      <header className="deal-payments-heading">
        <span className="deal-payments-heading-icon"><WalletCards aria-hidden /></span>
        <div>
          <h2>{texto.titulo}</h2>
          <p>{texto.descripcion}</p>
        </div>
      </header>
      {feedback && <Alert tone={feedback.tone}>{feedback.message}</Alert>}
      <Card className="contact-related deal-payments-overview">
        <dl className="deal-payments-summary">
          {summary.map(({ label, value, icon: Icon, tone, help }) => (
            <div className="deal-payment-stat" data-tone={tone} key={label}>
              <dt><span className="deal-payment-stat-icon"><Icon aria-hidden /></span>{label}</dt>
              <dd>{formatMoney(value, deal.currency)}</dd>
              {help && <p>{help}</p>}
            </div>
          ))}
        </dl>
        {payments.length ? (
          <section className="deal-payments-history">
            <header><h3>{texto.lista}</h3><Badge tone="blue">{payments.length}</Badge></header>
            <ul className="deal-payments-list" aria-label={texto.lista}>
              {payments.map((payment) => (
                <li key={payment.id}>
                  <div>
                    <strong>{formatMoney(payment.amount, deal.currency)}</strong>
                    <span>{texto.detalle(formatDay(payment.paidAt), payment.createdBy?.name ?? texto.sinAutor)}</span>
                    {payment.note && <p>{payment.note}</p>}
                  </div>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      className="action-button action-button--delete"
                      aria-label={texto.borrar(formatMoney(payment.amount, deal.currency))}
                      title={texto.borrar(formatMoney(payment.amount, deal.currency))}
                      disabled={pending}
                      onClick={() => remove(payment.id)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="deal-payments-empty-state"><Info aria-hidden />{texto.vacio}</p>
        )}
      </Card>
      {deal.status === "REJECTED" ? (
        <Card className="contact-related deal-payments-entry"><Alert tone="note">{texto.bloqueado}</Alert></Card>
      ) : !canAdd ? (
        <Card className="contact-related deal-payments-entry"><Alert tone="note">{texto.sinPermiso}</Alert></Card>
      ) : (
        <Card className="contact-related deal-payments-entry">
          <header className="deal-payments-entry-heading">
            <span><Wallet aria-hidden /></span>
            <div>
              <h3>{texto.registrarTitulo}</h3>
              <p>{texto.registrarAyuda}</p>
            </div>
          </header>
          <form onSubmit={submit} noValidate aria-busy={pending} className="deal-payments-form">
            <Field id="payment-amount" label={texto.monto} required error={errors.amount} icon="dinero">
              <Input id="payment-amount" name="amount" inputMode="decimal" maxLength={16} placeholder="0,00" required {...invalidProps("payment-amount", errors.amount)} />
            </Field>
            <Field id="payment-paidAt" label={texto.fecha} required error={errors.paidAt} icon="fecha">
              <Input id="payment-paidAt" name="paidAt" type="date" max={today} defaultValue={today} required {...invalidProps("payment-paidAt", errors.paidAt)} />
            </Field>
            <Field id="payment-note" label={texto.nota} error={errors.note} icon="texto">
              <textarea id="payment-note" name="note" className="input deal-textarea" placeholder={texto.notaPlaceholder} maxLength={500} {...invalidProps("payment-note", errors.note)} />
            </Field>
            <p className="field-hint deal-payments-note-help"><Info aria-hidden />{texto.notaAyuda}</p>
            <div className="deal-payments-actions">
              <Button type="reset" variant="ghost" onClick={() => { setErrors({}); setFeedback(null); }}>
                <RotateCcw aria-hidden />{texto.limpiar}
              </Button>
              <Button type="submit" loading={pending}><Send aria-hidden />{texto.registrar}</Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
