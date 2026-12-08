import {
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  CircleOff,
  Funnel as FunnelIcon,
  Percent,
  Plus,
  ReceiptText,
  Target,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { LossReason } from "@wave/shared";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { MOTIVO_CIERRE, TIPO_ACTIVIDAD } from "@/content/catalogos";
import { COMUN } from "@/content/comun";
import { DASHBOARD as t } from "@/content/dashboard";
import { ActivityTypeIcon } from "@/features/actividades/activity-type-icon";
import type { AgendaActivity } from "@/features/actividades/agenda";
import { apiError, authenticatedApi } from "@/lib/authenticated-api";
import { formatDate, formatMoney } from "@/lib/format";
import { actionable, goalProgress, weightedForecast } from "./dashboard-query";
import { RetryAlert } from "./retry-alert";

type Summary = {
  openDealsCount: number;
  openSubtotal: string;
  wonCount: number;
  wonSubtotal: string;
  wonTotalWithTax: string;
  lostCount: number;
  invoicedCount: number;
  invoicedSubtotal: string;
  winRate: number | null;
};
type FunnelRow = { stageId: string; stage: string; probability: number; count: number; subtotal: string };
type LossRow = { lossReason: string; count: number; subtotal: string };
type Goals = Parameters<typeof goalProgress>[0];

const percent = (ratio: number) =>
  new Intl.NumberFormat("es-EC", { style: "percent", maximumFractionDigits: 1 }).format(ratio);
const PENDING_LIMIT = 5;

type Loaded<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

/** Cada bloque falla por separado: un error no tumba el resto del Dashboard. */
async function load<T>(path: string): Promise<Loaded<T>> {
  try {
    const response = await authenticatedApi(path);
    return response.ok ? { data: (await response.json()) as T } : { error: await apiError(response) };
  } catch (error) {
    unstable_rethrow(error);
    return { error: COMUN.errores.conexion };
  }
}

type Props = Readonly<{ from: string; to: string; ownerId: string; userId: string; admin: boolean }>;

export async function DashboardPanels({ from, to, ownerId, userId, admin }: Props) {
  const query = new URLSearchParams({ from, to });
  if (ownerId) query.set("ownerId", ownerId);
  const year = Number(to.slice(0, 4));
  const month = Number(to.slice(5, 7));
  const [summary, funnel, losses, goals, activities] = await Promise.all([
    load<Summary>(`/analytics/summary?${query}`),
    load<FunnelRow[]>(`/analytics/funnel?${query}`),
    load<LossRow[]>(`/analytics/losses?${query}`),
    load<Goals>(`/analytics/goals?year=${year}&month=${month}`),
    load<{ data: AgendaActivity[] }>(`/activities?status=PENDING&assigneeId=${userId}`),
  ]);
  const report = (vista: string, status?: string) =>
    `/reportes?vista=${vista}${status ? `&status=${status}` : ""}&${query}`;

  return (
    <>
      <section aria-labelledby="dash-kpi-title">
        <h2 id="dash-kpi-title" className="sr-only">
          {t.kpi.titulo}
        </h2>
        {summary.data ? (
          <Kpis summary={summary.data} report={report} />
        ) : (
          <Card className="dash-panel">
            <RetryAlert title={t.kpi.error} detail={summary.error} />
          </Card>
        )}
      </section>
      <div className="dash-grid">
        <div className="dash-col">
          <Panel icon={FunnelIcon} title={t.embudo.titulo} note={t.embudo.descripcion} href="/pipeline" link={t.embudo.ver}>
            {funnel.data ? (
              <Funnel rows={funnel.data} ownerId={ownerId} />
            ) : (
              <RetryAlert title={t.embudo.error} detail={funnel.error} />
            )}
          </Panel>
          <Panel
            className="dash-panel--pending"
            title={t.pendientes.titulo}
            note={t.pendientes.descripcion}
            href={`/actividades?assigneeId=${userId}`}
            link={t.pendientes.ver}
            icon={CalendarDays}
            actionHref={`/actividades?assigneeId=${userId}&crear=1`}
            actionLabel={t.pendientes.crear}
          >
            {activities.data ? (
              <Pending activities={activities.data.data} userId={userId} />
            ) : (
              <RetryAlert title={t.pendientes.error} detail={activities.error} />
            )}
          </Panel>
        </div>
        <div className="dash-col">
          <Panel
            title={t.meta.titulo(monthLabel(year, month))}
            href={`/reportes?vista=vendedores&${monthQuery(year, month, ownerId)}`}
            link={t.meta.ver}
            icon={Target}
          >
            {goals.data ? (
              <Goal goals={goals.data} ownerId={ownerId} admin={admin} />
            ) : (
              <RetryAlert title={t.meta.error} detail={goals.error} />
            )}
            {funnel.data && (
              <dl className="dash-forecast">
                <div>
                  <dt>{t.meta.pronostico}</dt>
                  <dd>{formatMoney(weightedForecast(funnel.data))}</dd>
                  <dd className="dash-note">{t.meta.pronosticoDetalle}</dd>
                </div>
              </dl>
            )}
          </Panel>
          <Panel icon={CircleOff} title={t.perdidas.titulo} href={report("cierres", "LOST")} link={t.perdidas.ver}>
            {losses.data ? (
              <Losses rows={losses.data} />
            ) : (
              <RetryAlert title={t.perdidas.error} detail={losses.error} />
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

const monthLabel = (year: number, month: number) =>
  new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );

/** La meta es del mes completo, aunque el periodo elegido sea otro. */
function monthQuery(year: number, month: number, ownerId: string) {
  const day = (d: number) => new Date(Date.UTC(year, month - 1 + (d ? 0 : 1), d)).toISOString().slice(0, 10);
  const query = new URLSearchParams({ from: day(1), to: day(0) });
  if (ownerId) query.set("ownerId", ownerId);
  return query;
}

function Panel({
  title,
  note,
  href,
  link,
  icon: Icon,
  actionHref,
  actionLabel,
  className = "",
  children,
}: Readonly<{
  title: string;
  note?: string;
  href: string;
  link: string;
  icon: typeof FunnelIcon;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
  children: React.ReactNode;
}>) {
  return (
    <Card className={`dash-panel ${className}`}>
      <header className="dash-panel-head">
        <div className="dash-panel-title">
          <span className="dash-panel-icon"><Icon aria-hidden /></span>
          <span>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
          </span>
        </div>
        <Link className="dash-link dash-link--action" href={href}>
          {link}
        </Link>
      </header>
      {children}
      {actionHref && actionLabel && (
        <Link className="dash-create-action" href={actionHref}>
          <Plus aria-hidden />
          {actionLabel}
        </Link>
      )}
    </Card>
  );
}

function Kpis({ summary, report }: Readonly<{ summary: Summary; report: (vista: string, status?: string) => string }>) {
  const closed = summary.wonCount + summary.lostCount;
  const cards = [
    { label: t.kpi.abierto, value: formatMoney(summary.openSubtotal), detail: t.kpi.abiertoDetalle(summary.openDealsCount), href: report("negocios", "OPEN"), icon: BriefcaseBusiness, tone: "blue" },
    { label: t.kpi.ganado, value: formatMoney(summary.wonSubtotal), detail: t.kpi.ganadoDetalle(formatMoney(summary.wonTotalWithTax)), href: report("cierres", "WON"), icon: Trophy, tone: "dark" },
    { label: t.kpi.tasa, value: summary.winRate == null ? COMUN.sinDato : percent(summary.winRate), detail: t.kpi.tasaDetalle(summary.wonCount, closed), href: report("cierres"), icon: Percent, tone: "violet" },
    { label: t.kpi.facturado, value: formatMoney(summary.invoicedSubtotal), detail: t.kpi.facturadoDetalle(summary.invoicedCount), href: report("negocios", "WON"), icon: ReceiptText, tone: "teal" },
  ] as const;
  return (
    <div className="kpi-grid dash-kpis">
      {cards.map(({ label, value, detail, href, icon: Icon, tone }) => (
        <Link key={label} href={href} className={`card kpi-card dash-kpi dash-kpi--${tone}`}>
          <span className="dash-kpi-icon"><Icon aria-hidden /></span>
          <span className="dash-kpi-label">{label}</span>
          <strong>{value}</strong>
          <small>{detail}</small>
          <span className="dash-kpi-spark" aria-hidden><i /><i /><i /><i /><i /></span>
        </Link>
      ))}
    </div>
  );
}

/** Barra decorativa: el valor siempre está en texto a su lado, así que no depende del color ni del puntero. */
function Bar({ value, max, tone = "" }: Readonly<{ value: number; max: number; tone?: string }>) {
  return (
    <span className={`dash-track ${tone}`} aria-hidden>
      <span style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }} />
    </span>
  );
}

function Funnel({ rows, ownerId }: Readonly<{ rows: FunnelRow[]; ownerId: string }>) {
  if (!rows.length)
    return (
      <div className="dash-empty-state">
        <span className="dash-empty-icon"><FunnelIcon aria-hidden /></span>
        <strong>{t.embudo.vacio}</strong>
        <p>Amplía el periodo para ver oportunidades que ya están en curso.</p>
        <Link className="dash-empty-action" href={`/dashboard?periodo=90dias${ownerId ? `&ownerId=${ownerId}` : ""}`}>
          <CalendarDays aria-hidden />
          {t.embudo.ampliar}
        </Link>
      </div>
    );
  const max = Math.max(...rows.map((row) => Number(row.subtotal)));
  return (
    <ol className="dash-bars dash-funnel">
      {rows.map((row) => (
        <li key={row.stageId}>
          <Link href="/pipeline">
            <span className="dash-bar-name">
              <strong>{row.stage}</strong>
              <small>{t.embudo.probabilidad(row.probability)}</small>
            </span>
            <span className="dash-bar-value">
              <small>{t.negocios(row.count)}</small>
              <strong>{formatMoney(row.subtotal)}</strong>
            </span>
            <Bar value={Number(row.subtotal)} max={max} />
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Losses({ rows }: Readonly<{ rows: LossRow[] }>) {
  if (!rows.length) return <div className="dash-empty-state dash-empty-state--compact"><span className="dash-empty-icon"><ChartNoAxesColumnIncreasing aria-hidden /></span><strong>{t.perdidas.vacio}</strong><p>Aquí aparecerá el resumen cuando cierres negocios como perdidos.</p></div>;
  const sorted = [...rows].sort((a, b) => b.count - a.count || Number(b.subtotal) - Number(a.subtotal));
  return (
    <ol className="dash-bars">
      {sorted.map((row) => (
        <li key={row.lossReason}>
          <div>
            <span className="dash-bar-name">
              <strong>{MOTIVO_CIERRE[row.lossReason as LossReason] ?? t.perdidas.sinMotivo}</strong>
            </span>
            <span className="dash-bar-value">
              <small>{formatMoney(row.subtotal)}</small>
              <strong>{t.negocios(row.count)}</strong>
            </span>
            <Bar value={row.count} max={sorted[0]!.count} tone="dash-track--loss" />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Goal({ goals, ownerId, admin }: Readonly<{ goals: Goals; ownerId: string; admin: boolean }>) {
  const { rows, goal, won, ratio } = goalProgress(goals, ownerId);
  return (
    <>
      {ratio == null ? (
        <div className="dash-goal">
          <strong>{t.meta.sinMeta}</strong>
          <p>
            {t.meta.ganadoSinMeta(formatMoney(won))}.{" "}
            {admin ? (
              <Link className="dash-link" href="/configuracion">
                {t.meta.configurar}
              </Link>
            ) : (
              t.meta.pedir
            )}
          </p>
        </div>
      ) : (
        <div className="dash-goal">
          <p>
            <strong>{formatMoney(won)}</strong> {t.meta.ganado} {formatMoney(goal)}
          </p>
          <Bar value={Math.min(won, goal)} max={goal} tone={ratio >= 1 ? "dash-track--done" : ""} />
          <p>
            {t.meta.avance(percent(ratio))} · {ratio >= 1 ? t.meta.cumplida : t.meta.falta(formatMoney(goal - won))}
          </p>
        </div>
      )}
      {admin && !ownerId && rows.length > 1 && (
        <section className="dash-team" aria-label={t.meta.porVendedor}>
          <h3>{t.meta.porVendedor}</h3>
          <ul>
            {rows.map((row) => (
              <li key={row.userId}>
                <span>{row.user}</span>
                <span>
                  {formatMoney(row.wonSubtotal)}
                  <small>
                    {Number(row.goalAmount ?? 0) > 0 ? ` / ${formatMoney(row.goalAmount!)}` : ` · ${t.meta.sinMeta}`}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function activityHref(activity: AgendaActivity, userId: string) {
  if (activity.deal) return `/pipeline/${activity.deal.id}`;
  if (activity.contact) return `/contactos/${activity.contact.id}`;
  if (activity.company) return `/empresas/${activity.company.id}`;
  return `/actividades?assigneeId=${userId}`;
}

function Pending({ activities, userId }: Readonly<{ activities: AgendaActivity[]; userId: string }>) {
  const rows = actionable(activities);
  if (!rows.length) return (
    <div className="dash-empty-state dash-empty-state--pending">
      <span className="dash-empty-icon"><CalendarDays aria-hidden /></span>
      <strong>{t.pendientes.vacio}</strong>
      <p>Registra una llamada, reunión o seguimiento para mantener tus oportunidades en movimiento.</p>
    </div>
  );
  return (
    <ul className="dash-pending">
      {rows.slice(0, PENDING_LIMIT).map((activity) => (
        <li key={activity.id}>
          <Link href={activityHref(activity, userId)}>
            <span className="dash-pending-icon">
              <ActivityTypeIcon type={activity.type} />
              <span className="sr-only">{TIPO_ACTIVIDAD[activity.type]}</span>
            </span>
            <span className="dash-bar-name">
              <strong>{activity.subject}</strong>
              <small>
                {[
                  activity.deal?.title,
                  activity.contact && `${activity.contact.firstName} ${activity.contact.lastName}`,
                  activity.company?.name,
                ]
                  .filter(Boolean)
                  .join(" · ") || t.pendientes.sinVinculo}
              </small>
            </span>
            <span className="dash-pending-when">
              <Badge tone={activity.overdue ? "danger" : "blue"}>
                {activity.overdue ? t.pendientes.vencida : t.pendientes.hoy}
              </Badge>
              <small>{formatDate(activity.dueAt!)}</small>
            </span>
            <ChevronRight aria-hidden />
          </Link>
        </li>
      ))}
      {rows.length > PENDING_LIMIT && (
        <li className="dash-more">
          <Link className="dash-link" href={`/actividades?assigneeId=${userId}`}>
            {t.pendientes.mas(rows.length - PENDING_LIMIT)}
          </Link>
        </li>
      )}
    </ul>
  );
}
