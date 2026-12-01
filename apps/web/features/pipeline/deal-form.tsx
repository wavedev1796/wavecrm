"use client";
import { useActionState, useEffect, useState } from "react";
import { BriefcaseBusiness, Check } from "lucide-react";
import { formatAmount } from "@wave/shared";
import type { FieldIconName } from "@/components/form/field-icon";
import { Field } from "@/components/form/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { invalidProps } from "@/components/ui/field-error";
import { useFieldErrors } from "@/components/form/use-field-errors";
import { PIPELINE } from "@/content/pipeline";
import { CANAL_CONTACTO, PRIORIDAD_NEGOCIO, TIPO_NEGOCIO } from "@/content/catalogos";
import { saveDeal } from "./actions";
import { todayEcuador } from "./deal-validation";
import { StageProgress } from "./stage-progress";
import {
  emptyDeal,
  type Deal,
  type DealFormState,
  type DealValues,
  type Option,
  type Pipeline,
} from "./types";

const ICONS: Record<keyof DealValues, FieldIconName> = {
  title: "negocio",
  value: "dinero",
  pipelineId: "pipeline",
  stageId: "etapa",
  contactId: "persona",
  companyId: "empresa",
  ownerId: "responsable",
  expectedClose: "fecha",
  channel: "tipo",
  contactedAt: "fecha",
  channelDetail: "texto",
  description: "texto",
  priority: "tipo",
  dealType: "tipo",
};

type Props = {
  deal?: Deal;
  pipelineId: string;
  stageId: string;
  pipelines: Pipeline[];
  contacts: Option[];
  companies: Option[];
  users: Option[];
  onCancel: () => void;
  onSaved: (message: string) => void;
};
export function DealForm({
  deal,
  pipelineId,
  stageId,
  pipelines,
  contacts,
  companies,
  users,
  onCancel,
  onSaved,
}: Readonly<Props>) {
  const initial: DealFormState = {
    fieldErrors: {},
    values: {
      ...emptyDeal,
      pipelineId,
      stageId,
      ...(deal && {
        title: deal.title,
        value: deal.value == null ? "" : formatAmount(deal.value),
        pipelineId: deal.pipelineId,
        stageId: deal.stageId,
        contactId: deal.contactId ?? "",
        companyId: deal.companyId ?? "",
        ownerId: deal.ownerId ?? "",
        expectedClose: deal.expectedClose?.slice(0, 10) ?? "",
        channel: deal.channel ?? "",
        contactedAt: deal.contactedAt?.slice(0, 10) ?? todayEcuador(),
        channelDetail: deal.channelDetail ?? "",
        description: deal.description ?? "",
        priority: deal.priority ?? "MEDIUM",
        dealType: deal.dealType ?? "",
      }),
      ...(!deal && { contactedAt: todayEcuador() }),
    },
  };
  const [state, action, pending] = useActionState(saveDeal, initial);
  const { formRef, error, onChange } = useFieldErrors(state.fieldErrors, {
    companyId: "contactId",
  });
  const [selectedPipeline, setSelectedPipeline] = useState(
    initial.values.pipelineId,
  );
  const [selectedStage, setSelectedStage] = useState(initial.values.stageId);
  const locked = Boolean(deal?._count?.items);
  const stages = pipelines.find((p) => p.id === selectedPipeline)?.stages ?? [];
  const saveLabel = deal ? PIPELINE.save : PIPELINE.create;
  useEffect(() => {
    if (state.savedId) onSaved(state.feedback?.message ?? PIPELINE.created);
  }, [state.savedId, state.feedback, onSaved]);
  const props = (name: keyof DealValues) => ({
    id: "deal-" + name,
    name,
    ...invalidProps("deal-" + name, error(name)),
  });
  const field = (name: keyof DealValues, label: string, required = false) => ({
    id: "deal-" + name,
    label,
    required,
    error: error(name),
    icon: ICONS[name],
  });
  const options = (items: Option[], current: Option | null | undefined) =>
    current && !items.some((o) => o.id === current.id)
      ? [...items, current]
      : items;
  const contact = deal?.contact
    ? {
        id: deal.contact.id,
        name: deal.contact.firstName + " " + deal.contact.lastName,
      }
    : null;
  return (
    <form
      ref={formRef}
      action={action}
      onChange={onChange}
      className="contact-form contact-form--modal deal-form"
      noValidate
      aria-busy={pending}
    >
      {deal && <input type="hidden" name="id" value={deal.id} />}
      <header>
        <span className="contact-form-icon">
          <BriefcaseBusiness aria-hidden />
        </span>
        <div>
          <h2>{deal ? PIPELINE.editDeal : PIPELINE.newDeal}</h2>
          <p>{PIPELINE.help}</p>
        </div>
      </header>
      {state.feedback?.tone === "error" && (
        <Alert tone="error">{state.feedback.message}</Alert>
      )}
      <fieldset disabled={pending} className="deal-form-fields">
        <div className="contact-form-grid">
          <div className="deal-form-wide">
            <Field {...field("title", "Nombre del negocio", true)}>
              <Input
                {...props("title")}
                required
                autoFocus
                maxLength={160}
                defaultValue={state.values.title}
                placeholder="Ej. Renovacion de contrato anual"
              />
            </Field>
          </div>
          <Field {...field("value", "Monto estimado (USD)")}>
            <Input
              {...props("value")}
              readOnly={locked}
              inputMode="decimal"
              type="text"
              defaultValue={state.values.value}
              placeholder="Por definir"
              {...(locked && { "aria-describedby": "deal-value-hint" })}
            />
            {locked && (
              <p id="deal-value-hint" className="field-hint">
                {PIPELINE.valueFromItems}
              </p>
            )}
          </Field>
          {locked && <input type="hidden" name="valueLocked" value="1" />}
          <Field {...field("expectedClose", "Fecha estimada de cierre")}>
            <Input
              {...props("expectedClose")}
              type="date"
              defaultValue={state.values.expectedClose}
            />
          </Field>
          <Field {...field("channel", "Canal de contacto", !deal)}>
            <Select {...props("channel")} defaultValue={state.values.channel} required={!deal}>
              <option value="">Selecciona un canal</option>
              {Object.entries(CANAL_CONTACTO).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
          <Field {...field("contactedAt", "Fecha del primer contacto")}>
            <Input {...props("contactedAt")} type="date" max={todayEcuador()} defaultValue={state.values.contactedAt} />
          </Field>
          <Field {...field("channelDetail", "Detalle del canal")}>
            <Input {...props("channelDetail")} maxLength={120} defaultValue={state.values.channelDetail} placeholder="Ej. campaña, referido, número" />
          </Field>
          <Field {...field("priority", "Prioridad")}>
            <Select {...props("priority")} defaultValue={state.values.priority}>
              {Object.entries(PRIORIDAD_NEGOCIO).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
          <Field {...field("dealType", "Tipo de negocio")}>
            <Select {...props("dealType")} defaultValue={state.values.dealType}>
              <option value="">Sin especificar</option>
              {Object.entries(TIPO_NEGOCIO).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
          <div className="deal-form-wide">
            <Field {...field("description", "Contexto del primer contacto")}>
              <textarea {...props("description")} className="input deal-textarea" maxLength={2000} rows={3} defaultValue={state.values.description} placeholder="¿Qué necesita el cliente y qué conversaron?" />
            </Field>
          </div>
          {/* Al editar, la etapa cambia solo por el tablero o la ficha: así pasa por las reglas de transición. */}
          {deal && <input type="hidden" name="pipelineId" value={selectedPipeline} />}
          {deal && <input type="hidden" name="stageId" value={selectedStage} />}
          <Field {...field("pipelineId", "Pipeline", true)}>
            <Select
              {...props("pipelineId")}
              value={selectedPipeline}
              disabled={Boolean(deal)}
              required
              onChange={(event) => {
                setSelectedPipeline(event.target.value);
                setSelectedStage(
                  pipelines.find((p) => p.id === event.target.value)?.stages[0]
                    ?.id ?? "",
                );
              }}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          {/* Al editar, la etapa es solo lectura: barra de avance en vez de un selector deshabilitado. */}
          <Field {...field("stageId", "Etapa", !deal)}>
            {deal ? (
              <>
                <StageProgress stages={stages} currentId={selectedStage} describedBy="deal-stage-hint" />
                <p id="deal-stage-hint" className="field-hint">
                  {PIPELINE.stageLocked}
                </p>
              </>
            ) : (
              <Select
                {...props("stageId")}
                value={selectedStage}
                required
                onChange={(event) => {
                  setSelectedStage(event.target.value);
                }}
              >
                <option value="">Selecciona una etapa</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.probability}%
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <p className="deal-form-wide deal-form-hint">{PIPELINE.linked}</p>
          <Field {...field("contactId", "Contacto")}>
            <Select
              {...props("contactId")}
              defaultValue={state.values.contactId}
            >
              <option value="">Selecciona un contacto</option>
              {options(contacts, contact).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field {...field("companyId", "Empresa")}>
            <Select
              {...props("companyId")}
              defaultValue={state.values.companyId}
            >
              <option value="">Selecciona una empresa</option>
              {options(companies, deal?.company).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field {...field("ownerId", "Responsable")}>
            <Select {...props("ownerId")} defaultValue={state.values.ownerId}>
              <option value="">
                {deal ? "Conservar responsable" : "Asignarme este negocio"}
              </option>
              {options(users, deal?.owner).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </fieldset>
      <footer>
        <Button
          variant="secondary"
          type="button"
          onClick={onCancel}
          disabled={pending}
        >
          {PIPELINE.cancel}
        </Button>
        <Button type="submit" loading={pending} className="action-button action-button--success">
          <Check aria-hidden />
          {pending ? "Guardando..." : saveLabel}
        </Button>
      </footer>
    </form>
  );
}
