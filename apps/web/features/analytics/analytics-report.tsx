import { Card } from "@/components/ui/card";
import { Table } from "@/components/ui/table";
import { formatMoney } from "@/lib/format";
import { CANAL_CONTACTO } from "@/content/catalogos";
import { ReportActions } from "./report-actions";

type Summary = {
  openDealsCount: number;
  openSubtotal: string;
  openTotalWithTax: string;
  wonCount: number;
  wonSubtotal: string;
  wonTotalWithTax: string;
  lostCount: number;
  lostSubtotal: string;
  rejectedCount: number;
  invoicedCount: number;
  invoicedSubtotal: string;
  winRate: number | null;
  byChannel?: { channel: string; count: number; wonSubtotal: string }[];
};
type Row = Record<string, string | number | null>;
const rate = (v: number | null | undefined) =>
  v == null ? "—" : `${(v * 100).toFixed(1)}%`;
const metric = (label: string, value: string | number, detail?: string) => (
  <Card className="analytics-metric" key={label}>
    <span>{label}</span>
    <strong>{value}</strong>
    {detail && <small>{detail}</small>}
  </Card>
);

export function AnalyticsReport({
  summary,
  funnel,
  losses,
  owners,
  forecast,
}: {
  summary: Summary;
  funnel: Row[];
  losses: Row[];
  owners: Row[];
  forecast: {
    openSubtotal: string;
    weightedForecast: string;
    wonMonthSubtotal: string;
    byStage: Row[];
  };
}) {
  const exportRows = [
    {
      seccion: "Resumen",
      openDealsCount: summary.openDealsCount,
      openSubtotal: summary.openSubtotal,
      openTotalWithTax: summary.openTotalWithTax,
      wonCount: summary.wonCount,
      wonSubtotal: summary.wonSubtotal,
      wonTotalWithTax: summary.wonTotalWithTax,
      lostCount: summary.lostCount,
      lostSubtotal: summary.lostSubtotal,
      rejectedCount: summary.rejectedCount,
      invoicedCount: summary.invoicedCount,
      invoicedSubtotal: summary.invoicedSubtotal,
      winRate: summary.winRate,
      weightedForecast: forecast.weightedForecast,
      wonMonthSubtotal: forecast.wonMonthSubtotal,
    },
    ...(summary.byChannel ?? []).map((r) => ({ seccion: "Ganados por canal", channel: r.channel, count: r.count, wonSubtotal: r.wonSubtotal })),
    ...funnel.map((r) => ({ seccion: "Embudo", ...r })),
    ...losses.map((r) => ({ seccion: "Motivos de pérdida", ...r })),
    ...owners.map((r) => ({ seccion: "Por responsable", ...r })),
    ...forecast.byStage.map((r) => ({ seccion: "Pronóstico por etapa", ...r })),
  ];
  return (
    <div className="analytics-page">
      <div className="analytics-top">
        <p>
          Importes en USD. Subtotal es comercial y excluye IVA; total con IVA se
          muestra para conciliación.
        </p>
        <ReportActions rows={exportRows} />
      </div>
      <section className="analytics-metrics" aria-label="Resumen comercial">
        {metric(
          "Pipeline abierto",
          formatMoney(summary.openSubtotal),
          `${summary.openDealsCount} negocios · con IVA ${formatMoney(summary.openTotalWithTax)}`,
        )}
        {metric(
          "Ganado en el periodo",
          formatMoney(summary.wonSubtotal),
          `${summary.wonCount} negocios · con IVA ${formatMoney(summary.wonTotalWithTax)}`,
        )}
        {metric(
          "Perdido",
          formatMoney(summary.lostSubtotal),
          `${summary.lostCount} negocios`,
        )}
        {metric(
          "Tasa de cierre",
          rate(summary.winRate),
          `${summary.wonCount} ganados / ${summary.wonCount + summary.lostCount} cierres`,
        )}
        {metric(
          "Facturado autorizado",
          formatMoney(summary.invoicedSubtotal),
          `${summary.invoicedCount} negocios con Billing AUTHORIZED`,
        )}
        {metric("Rechazado", summary.rejectedCount)}
        {metric(
          "Pronóstico ponderado",
          formatMoney(forecast.weightedForecast),
          `Pipeline bruto ${formatMoney(forecast.openSubtotal)} · ganado este mes ${formatMoney(forecast.wonMonthSubtotal)}`,
        )}
      </section>
      <section className="analytics-grid">
        <Card>
          <h2>Negocios ganados por canal</h2>
          <Table>
            <thead><tr><th>Canal</th><th>Negocios</th><th>Subtotal ganado</th></tr></thead>
            <tbody>
              {(summary.byChannel ?? []).map((row) => <tr key={row.channel}><td>{row.channel === "SIN_CANAL" ? "Sin canal" : CANAL_CONTACTO[row.channel as keyof typeof CANAL_CONTACTO]}</td><td>{row.count}</td><td>{formatMoney(row.wonSubtotal)}</td></tr>)}
              {!summary.byChannel?.length && <tr><td colSpan={3}>Sin negocios ganados con canal registrado.</td></tr>}
            </tbody>
          </Table>
        </Card>
        <Card>
          <h2>Embudo por etapa</h2>
          <Table>
            <thead>
              <tr>
                <th>Etapa</th>
                <th>Negocios</th>
                <th>Probabilidad</th>
                <th>Subtotal</th>
                <th>Total con IVA</th>
              </tr>
            </thead>
            <tbody>
              {funnel.map((r) => (
                <tr key={String(r.stageId)}>
                  <td>{r.stage}</td>
                  <td>{r.count}</td>
                  <td>{r.probability}%</td>
                  <td>{formatMoney(Number(r.subtotal))}</td>
                  <td>{formatMoney(Number(r.totalWithTax))}</td>
                </tr>
              ))}
              {!funnel.length && (
                <tr>
                  <td colSpan={5}>Sin negocios abiertos en el periodo.</td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
        <Card>
          <h2>Motivos de pérdida</h2>
          <Table>
            <thead>
              <tr>
                <th>Motivo</th>
                <th>Cantidad</th>
                <th>Subtotal</th>
                <th>Porcentaje</th>
              </tr>
            </thead>
            <tbody>
              {losses.map((r) => (
                <tr key={String(r.lossReason)}>
                  <td>{r.lossReason}</td>
                  <td>{r.count}</td>
                  <td>{formatMoney(Number(r.subtotal))}</td>
                  <td>{Number(r.percent).toFixed(1)}%</td>
                </tr>
              ))}
              {!losses.length && (
                <tr>
                  <td colSpan={4}>Sin negocios perdidos en el periodo.</td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
      </section>
      <Card>
        <h2>Rendimiento por vendedor</h2>
        <Table>
          <thead>
            <tr>
              <th>Responsable</th>
              <th>Abiertos</th>
              <th>Ganados</th>
              <th>Perdidos</th>
              <th>Tasa</th>
              <th>Subtotal ganado</th>
              <th>Avance de meta</th>
            </tr>
          </thead>
          <tbody>
            {owners.map((r) => (
              <tr key={String(r.ownerId)}>
                <td>{r.owner}</td>
                <td>{r.openCount}</td>
                <td>{r.wonCount}</td>
                <td>{r.lostCount}</td>
                <td>{rate(r.winRate == null ? null : Number(r.winRate))}</td>
                <td>{formatMoney(Number(r.wonSubtotal))}</td>
                <td>
                  {r.goalAmount == null
                    ? "Sin meta configurada"
                    : `${formatMoney(Number(r.wonSubtotal))} / ${formatMoney(Number(r.goalAmount))} (${r.goalProgressPercent}%)`}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <h2>Pronóstico ponderado por etapa</h2>
        <p>
          Fórmula: subtotal × probabilidad de etapa ÷ 100. El pronóstico no
          incluye negocios ganados.
        </p>
        <Table>
          <thead>
            <tr>
              <th>Etapa</th>
              <th>Probabilidad aplicada</th>
              <th>Pipeline bruto</th>
              <th>Pronóstico</th>
            </tr>
          </thead>
          <tbody>
            {forecast.byStage.map((r) => (
              <tr key={String(r.stageId)}>
                <td>{r.stage}</td>
                <td>{r.probability}%</td>
                <td>{formatMoney(Number(r.openSubtotal))}</td>
                <td>{formatMoney(Number(r.weightedForecast))}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
