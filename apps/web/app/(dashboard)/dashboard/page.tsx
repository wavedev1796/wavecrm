import Link from "next/link";
import { Card } from "@/components/ui/card";
import { authenticatedApi } from "@/lib/authenticated-api";
import { formatMoney } from "@/lib/format";
import { currentUser } from "@/lib/server-data";

export default async function DashboardPage() {
  const [meResponse, goalsResponse, forecastResponse] = await Promise.all([
    currentUser(),
    authenticatedApi("/analytics/goals"),
    authenticatedApi("/analytics/forecast"),
  ]);
  const me = meResponse as { role: string } | null;
  const admin = me?.role === "ADMIN";
  const goals = goalsResponse.ok
    ? ((await goalsResponse.json()) as {
        year: number;
        month: number;
        rows: {
          userId: string;
          user: string;
          goalAmount: string | null;
          wonSubtotal: string;
          progressPercent: number | null;
        }[];
        totalGoal: string;
        totalWonSubtotal: string;
      })
    : null;
  const forecast = forecastResponse.ok
    ? ((await forecastResponse.json()) as {
        openSubtotal: string;
        weightedForecast: string;
        wonMonthSubtotal: string;
        byStage: {
          stageId: string;
          stage: string;
          probability: number;
          openSubtotal: string;
          weightedForecast: string;
        }[];
      })
    : null;
  const label = goals
    ? new Intl.DateTimeFormat("es-EC", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(goals.year, goals.month - 1, 1)))
    : "Este mes";
  return (
    <div className="dashboard-page">
      <p className="dashboard-period">{label}</p>
      <section className="analytics-metrics">
        <Card className="analytics-metric">
          <span>{admin ? "Ganado del equipo" : "Ganado este mes"}</span>
          <strong>{formatMoney(goals?.totalWonSubtotal ?? 0)}</strong>
          <small>
            Subtotal sin IVA ·{" "}
            {admin
              ? `${goals?.rows.length ?? 0} vendedores incluidos`
              : "solo tus negocios"}
          </small>
        </Card>
        <Card className="analytics-metric">
          <span>{admin ? "Meta del equipo" : "Mi meta del mes"}</span>
          <strong>
            {Number(goals?.totalGoal ?? 0) > 0
              ? formatMoney(goals!.totalGoal)
              : "Sin meta configurada"}
          </strong>
          <small>
            {Number(goals?.totalGoal ?? 0) > 0
              ? `Avance ${((Number(goals!.totalWonSubtotal) / Number(goals!.totalGoal)) * 100).toFixed(1)}%`
              : admin
                ? "Configura las metas mensuales"
                : "Solicita a ADMIN que configure tu meta"}
          </small>
        </Card>
        <Card className="analytics-metric">
          <span>Pipeline abierto</span>
          <strong>{formatMoney(forecast?.openSubtotal ?? 0)}</strong>
          <small>Subtotal bruto, sin IVA</small>
        </Card>
        <Card className="analytics-metric">
          <span>Pronóstico ponderado</span>
          <strong>{formatMoney(forecast?.weightedForecast ?? 0)}</strong>
          <small>
            Ganado este mes, separado:{" "}
            {formatMoney(forecast?.wonMonthSubtotal ?? 0)}
          </small>
        </Card>
      </section>
      <Card>
        <div className="dashboard-section-heading">
          <div>
            <h2>Pronóstico por etapa</h2>
            <p>Subtotal abierto × probabilidad configurada en cada etapa.</p>
          </div>
          <Link className="button button--secondary" href="/reportes?vista=resumen">
            Ver reportes
          </Link>
        </div>
        <div className="forecast-stage-list">
          {forecast?.byStage.map((row) => (
            <div key={row.stageId}>
              <span>
                {row.stage} <small>{row.probability}%</small>
              </span>
              <strong>{formatMoney(row.weightedForecast)}</strong>
              <small>bruto {formatMoney(row.openSubtotal)}</small>
            </div>
          ))}
          {!forecast?.byStage.length && (
            <p>No hay negocios abiertos para pronosticar.</p>
          )}
        </div>
      </Card>
      <Card>
        <div className="dashboard-section-heading">
          <div>
            <h2>Avance por vendedor</h2>
            <p>
              Se actualiza con negocios actualmente WON y fecha de cierre de
              Ecuador.
            </p>
          </div>
          <Link className="button button--secondary" href="/reportes?vista=vendedores">
            Ver análisis
          </Link>
        </div>
        <div className="goal-progress-list">
          {goals?.rows.map((row) => (
            <div key={row.userId}>
              <span>{row.user}</span>
              <strong>
                {formatMoney(row.wonSubtotal)} /{" "}
                {row.goalAmount && Number(row.goalAmount) > 0
                  ? formatMoney(row.goalAmount)
                  : "Sin meta configurada"}
              </strong>
              <small>
                {row.progressPercent == null ? "—" : `${row.progressPercent}%`}
              </small>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
