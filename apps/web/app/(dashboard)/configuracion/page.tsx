import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { CONFIGURACION } from "@/content/configuracion";
import { authenticatedApi } from "@/lib/authenticated-api";
import { appSettings, currentUser } from "@/lib/server-data";
import { SettingsForm } from "../../../features/configuracion/settings-form";
import { GoalForm } from "@/features/analytics/goal-form";
import { formatMoney } from "@/lib/format";
import { Select } from "@/components/ui/select";

export default async function ConfiguracionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const me = await currentUser();
  const role = (me as { role?: string } | null)?.role;
  if (role !== "ADMIN") redirect("/pipeline");

  const now = new Date(Date.now() - 5 * 60 * 60 * 1000);
  const year = Number(params.year) || now.getUTCFullYear();
  const month = Number(params.month) || now.getUTCMonth() + 1;

  const [settingsResult, goalsResponse] = await Promise.all([
    appSettings(),
    authenticatedApi(`/analytics/goals?year=${year}&month=${month}`),
  ]);
  const settings = settingsResult as { taxRate?: number } | null;
  if (typeof settings?.taxRate !== "number")
    return <Alert tone="error">{CONFIGURACION.errorCarga}</Alert>;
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
  return (
    <div className="settings-page">
      <Card className="settings-card">
        <h2>{CONFIGURACION.iva.titulo}</h2>
        <p>{CONFIGURACION.iva.ayuda}</p>
        <SettingsForm taxRate={settings.taxRate} />
      </Card>
      <Card className="settings-card sales-goals">
        <h2>Metas mensuales</h2>
        <p>
          Define la meta comercial en USD por vendedor. El avance se calcula con
          negocios actualmente ganados y su fecha de cierre en hora de Ecuador.
        </p>
        <form method="get" className="analytics-filters">
          <label>
            Mes{" "}
            <Select name="month" defaultValue={String(month)}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {new Intl.DateTimeFormat("es-EC", {
                    month: "long",
                    timeZone: "UTC",
                  }).format(new Date(Date.UTC(2026, i, 1)))}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Año{" "}
            <input
              type="number"
              name="year"
              min="2000"
              max="9999"
              defaultValue={year}
            />
          </label>
          <button className="button button--secondary" type="submit">
            Ver periodo
          </button>
        </form>
        {goals ? (
          <>
            <div className="goal-team-summary">
              <span>
                Meta del equipo <strong>{formatMoney(goals.totalGoal)}</strong>
              </span>
              <span>
                Ganado este mes{" "}
                <strong>{formatMoney(goals.totalWonSubtotal)}</strong>
              </span>
            </div>
            <div className="goal-edit-list">
              {goals.rows.map((row) => (
                <GoalForm
                  key={row.userId}
                  userId={row.userId}
                  name={row.user}
                  year={year}
                  month={month}
                  amount={row.goalAmount}
                />
              ))}
            </div>
            {!goals.rows.length && (
              <p>No hay vendedores activos para configurar.</p>
            )}
          </>
        ) : (
          <Alert tone="error">No pudimos cargar las metas.</Alert>
        )}
      </Card>
    </div>
  );
}
