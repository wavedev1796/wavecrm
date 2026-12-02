import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { CANAL_CONTACTO, PRIORIDAD_NEGOCIO } from "@/content/catalogos";
import { authenticatedApi } from "@/lib/authenticated-api";
import { AnalyticsReport } from "./analytics-report";

type Params = Record<string, string | string[] | undefined>;
type Person = { id: string; name: string };
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** Pestaña «Resumen» de /reportes: el panel analítico de CRM-32 con sus filtros propios. */
export async function ResumenPanel({
  params,
  from,
  to,
  users,
}: Readonly<{ params: Params; from: string; to: string; users: Person[] | null }>) {
  const ownerId = one(params.ownerId);
  const pipelineId = one(params.pipelineId);
  const channel = one(params.channel);
  const priority = one(params.priority);
  const q = new URLSearchParams({ from, to });
  if (ownerId) q.set("ownerId", ownerId);
  if (pipelineId) q.set("pipelineId", pipelineId);
  if (channel) q.set("channel", channel);
  if (priority) q.set("priority", priority);
  const [summaryRes, funnelRes, lossesRes, ownersRes, forecastRes, pipelinesRes] = await Promise.all([
    authenticatedApi(`/analytics/summary?${q}`),
    authenticatedApi(`/analytics/funnel?${q}`),
    authenticatedApi(`/analytics/losses?${q}`),
    authenticatedApi(`/analytics/by-owner?${q}`),
    authenticatedApi(`/analytics/forecast?${q}`),
    authenticatedApi("/pipelines"),
  ]);
  if (!summaryRes.ok || !funnelRes.ok || !lossesRes.ok || !ownersRes.ok || !forecastRes.ok)
    return <Alert tone="error">No pudimos cargar los reportes. Recarga la página.</Alert>;
  const [summary, funnel, losses, owners, forecast] = await Promise.all([
    summaryRes.json(),
    funnelRes.json(),
    lossesRes.json(),
    ownersRes.json(),
    forecastRes.json(),
  ]);
  const pipelines = pipelinesRes.ok ? ((await pipelinesRes.json()) as Person[]) : [];
  return (
    <>
      <Card>
        <form method="get" action="/reportes" className="analytics-filters">
          <input type="hidden" name="vista" value="resumen" />
          <label>
            Desde <input type="date" name="from" defaultValue={from} />
          </label>
          <label>
            Hasta <input type="date" name="to" defaultValue={to} />
          </label>
          <label>
            Pipeline{" "}
            <Select name="pipelineId" defaultValue={pipelineId}>
              <option value="">Todos</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Canal{" "}
            <Select name="channel" defaultValue={channel}>
              <option value="">Todos</option>
              {Object.entries(CANAL_CONTACTO).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Prioridad{" "}
            <Select name="priority" defaultValue={priority}>
              <option value="">Todas</option>
              {Object.entries(PRIORIDAD_NEGOCIO).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          {users && (
            <label>
              Responsable{" "}
              <Select name="ownerId" defaultValue={ownerId}>
                <option value="">Todo el equipo</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <button className="button button--secondary" type="submit">
            Aplicar filtros
          </button>
        </form>
      </Card>
      <AnalyticsReport
        summary={summary as never}
        funnel={funnel as never}
        losses={losses as never}
        owners={owners as never}
        forecast={forecast as never}
      />
    </>
  );
}
