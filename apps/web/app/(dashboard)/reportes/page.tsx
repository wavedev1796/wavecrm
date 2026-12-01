import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { AnalyticsReport } from "@/features/analytics/analytics-report";
import { authenticatedApi } from "@/lib/authenticated-api";
import { currentUser } from "@/lib/server-data";
import { CANAL_CONTACTO, PRIORIDAD_NEGOCIO } from "@/content/catalogos";

type Params = Promise<Record<string, string | string[] | undefined>>;
export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Params;
}) {
  const params = await searchParams;
  const now = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const today = now.toISOString().slice(0, 10);
  const from =
    typeof params.from === "string" ? params.from : `${today.slice(0, 8)}01`;
  const to = typeof params.to === "string" ? params.to : today;
  const ownerId = typeof params.ownerId === "string" ? params.ownerId : "";
  const pipelineId =
    typeof params.pipelineId === "string" ? params.pipelineId : "";
  const channel = typeof params.channel === "string" ? params.channel : "";
  const priority = typeof params.priority === "string" ? params.priority : "";
  const me = await currentUser() as { role: string } | null;
  const q = new URLSearchParams({ from, to });
  if (ownerId) q.set("ownerId", ownerId);
  if (pipelineId) q.set("pipelineId", pipelineId);
  if (channel) q.set("channel", channel);
  if (priority) q.set("priority", priority);
  const [
    summaryRes,
    funnelRes,
    lossesRes,
    ownersRes,
    forecastRes,
    usersRes,
    pipelinesRes,
  ] = await Promise.all([
    authenticatedApi(`/analytics/summary?${q}`),
    authenticatedApi(`/analytics/funnel?${q}`),
    authenticatedApi(`/analytics/losses?${q}`),
    authenticatedApi(`/analytics/by-owner?${q}`),
    authenticatedApi(
      `/analytics/forecast?${q.toString()}`,
    ),
    me?.role === "ADMIN"
      ? authenticatedApi("/users?status=active&role=VENDEDOR&limit=100&page=1")
      : Promise.resolve(null),
    authenticatedApi("/pipelines"),
  ]);
  if (
    !summaryRes.ok ||
    !funnelRes.ok ||
    !lossesRes.ok ||
    !ownersRes.ok ||
    !forecastRes.ok
  )
    return (
      <Alert tone="error">
        No pudimos cargar los reportes. Recarga la página.
      </Alert>
    );
  const [summary, funnel, losses, owners, forecast] = await Promise.all([
    summaryRes.json(),
    funnelRes.json(),
    lossesRes.json(),
    ownersRes.json(),
    forecastRes.json(),
  ]);
  const users = usersRes?.ok
    ? (((await usersRes.json()) as { data?: { id: string; name: string }[] })
        .data ?? [])
    : [];
  const pipelines = pipelinesRes?.ok
    ? ((await pipelinesRes.json()) as { id: string; name: string }[])
    : [];
  return (
    <div className="analytics-page">
      <Card>
        <form method="get" className="analytics-filters">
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
              {Object.entries(CANAL_CONTACTO).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </label>
          <label>
            Prioridad{" "}
            <Select name="priority" defaultValue={priority}>
              <option value="">Todas</option>
              {Object.entries(PRIORIDAD_NEGOCIO).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </label>
          {me?.role === "ADMIN" && (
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
    </div>
  );
}
