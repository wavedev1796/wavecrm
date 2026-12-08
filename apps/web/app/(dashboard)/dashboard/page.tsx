import { BarChart3, Filter } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DASHBOARD as t } from "@/content/dashboard";
import { DashboardPanels } from "@/features/dashboard/dashboard-panels";
import { dashboardParams, PERIODOS } from "@/features/dashboard/dashboard-query";
import { PanelsSkeleton } from "@/features/dashboard/dashboard-skeleton";
import { RetryAlert } from "@/features/dashboard/retry-alert";
import { authenticatedApi } from "@/lib/authenticated-api";
import { formatDay } from "@/lib/format";
import { currentUser } from "@/lib/server-data";

type Params = Promise<Record<string, string | string[] | undefined>>;
type Person = { id: string; name: string };

/** Vendedores del filtro (solo ADMIN); `null` si no se pudieron cargar. */
async function sellers(): Promise<Person[] | null> {
  try {
    const response = await authenticatedApi("/users?status=active&role=VENDEDOR&limit=100&page=1");
    return response.ok ? ((await response.json()) as { data: Person[] }).data : null;
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}

/** CRM-33: vista de inicio. Los filtros viven en la URL y todos los bloques del periodo usan los mismos. */
export default async function DashboardPage({ searchParams }: { searchParams: Params }) {
  const { periodo, from, to, ...raw } = dashboardParams(await searchParams);
  const me = (await currentUser()) as { id: string; role: string } | null;
  if (!me) return <RetryAlert title={t.kpi.error} />;
  const admin = me.role === "ADMIN";
  // El filtro de vendedor es de ADMIN: en la URL de un vendedor se ignora y el API ya limita su alcance.
  const ownerId = admin ? raw.ownerId : "";
  const people = admin ? await sellers() : [];
  const custom = periodo === "personalizado";

  return (
    <div className="dashboard-page">
      <header className="dash-page-heading">
        <span className="dash-page-heading-icon"><BarChart3 aria-hidden /></span>
        <div>
          <h1>Resumen de ventas</h1>
          <p>Visualiza el estado de tus oportunidades, resultados y metas.</p>
        </div>
      </header>
      <Card className="dash-toolbar">
        <div>
          <nav className="dash-presets" aria-label={t.filtros.periodo}>
            {PERIODOS.map((option) => {
              const query = new URLSearchParams({ periodo: option });
              if (option === "personalizado") {
                query.set("from", from);
                query.set("to", to);
              }
              if (ownerId) query.set("ownerId", ownerId);
              return (
                <Link
                  key={option}
                  href={`/dashboard?${query}`}
                  className={option === periodo ? "is-active" : undefined}
                  aria-current={option === periodo ? "true" : undefined}
                >
                  {t.filtros[option]}
                </Link>
              );
            })}
          </nav>
          <p className="dash-range">
            {formatDay(from)} – {formatDay(to)}
          </p>
        </div>
        {(custom || people?.length) && (
          <form method="get" action="/dashboard" className="dash-form" key={`${periodo}${from}${to}${ownerId}`}>
            <input type="hidden" name="periodo" value={periodo} />
            {custom && (
              <>
                <label>
                  <span>{t.filtros.desde}</span>
                  <Input type="date" name="from" defaultValue={from} required />
                </label>
                <label>
                  <span>{t.filtros.hasta}</span>
                  <Input type="date" name="to" defaultValue={to} required />
                </label>
              </>
            )}
            {people?.length ? (
              <label>
                <span>{t.filtros.vendedor}</span>
                <Select name="ownerId" defaultValue={ownerId}>
                  <option value="">{t.filtros.todos}</option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            <Button type="submit" variant="secondary">
              <Filter aria-hidden />
              {t.filtros.aplicar}
            </Button>
          </form>
        )}
      </Card>
      {!people && <RetryAlert title={t.error.vendedores} />}
      {from > to ? (
        <Alert tone="error">{t.filtros.rangoInvalido}</Alert>
      ) : (
        <Suspense key={`${from}${to}${ownerId}`} fallback={<PanelsSkeleton />}>
          <DashboardPanels from={from} to={to} ownerId={ownerId} userId={me.id} admin={admin} />
        </Suspense>
      )}
    </div>
  );
}
