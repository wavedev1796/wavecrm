import { Filter } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/layout/loading-skeletons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { ESTADO_NEGOCIO } from "@/content/catalogos";
import { COMUN } from "@/content/comun";
import { REPORTES as texto } from "@/content/reportes";
import { ResumenPanel } from "@/features/analytics/resumen-panel";
import { ReportResults } from "@/features/reportes/report-results";
import { reportParams, type Vista } from "@/features/reportes/report-query";
import { authenticatedApi } from "@/lib/authenticated-api";
import { currentUser } from "@/lib/server-data";

type Params = Promise<Record<string, string | string[] | undefined>>;
const TABS: Vista[] = ["negocios", "cierres", "vendedores", "resumen"];

/** CRM-34: tres reportes exportables y el resumen analítico de CRM-32, en pestañas por URL. */
export default async function ReportesPage({ searchParams }: { searchParams: Params }) {
  const raw = await searchParams;
  const p = reportParams(raw);
  const me = (await currentUser()) as { role: string } | null;
  const usersRes =
    me?.role === "ADMIN" ? await authenticatedApi("/users?status=active&role=VENDEDOR&limit=100&page=1") : null;
  const users = usersRes?.ok
    ? (((await usersRes.json()) as { data?: { id: string; name: string }[] }).data ?? [])
    : null;
  // Al cambiar de pestaña se conservan periodo y vendedor.
  const keep = new URLSearchParams({ from: p.from, to: p.to });
  if (p.ownerId) keep.set("ownerId", p.ownerId);

  return (
    <div className="analytics-page">
      <nav className="report-tabs" aria-label={texto.pestanas.etiqueta}>
        {TABS.map((tab) => (
          <Link
            key={tab}
            href={`/reportes?vista=${tab}&${keep}`}
            className={`report-tab${p.vista === tab ? " is-active" : ""}`}
            aria-current={p.vista === tab ? "page" : undefined}
          >
            {texto.pestanas[tab]}
          </Link>
        ))}
      </nav>
      {p.vista === "resumen" ? (
        <ResumenPanel params={raw} from={p.from} to={p.to} users={users} />
      ) : (
        <Card className="report-card">
          <form method="get" action="/reportes" className="analytics-filters">
            <input type="hidden" name="vista" value={p.vista} />
            <label>
              {texto.filtros.desde} <input type="date" name="from" defaultValue={p.from} required />
            </label>
            <label>
              {texto.filtros.hasta} <input type="date" name="to" defaultValue={p.to} required />
            </label>
            {users && (
              <label>
                {texto.filtros.vendedor}
                <Select name="ownerId" defaultValue={p.ownerId}>
                  <option value="">{texto.filtros.todoElEquipo}</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {p.vista !== "vendedores" && (
              <label>
                {texto.filtros.estado}
                <Select name="status" defaultValue={p.status}>
                  <option value="">{texto.filtros.todosLosEstados}</option>
                  {Object.entries(ESTADO_NEGOCIO)
                    .filter(([key]) => p.vista === "negocios" || key === "WON" || key === "LOST")
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </Select>
              </label>
            )}
            <Button type="submit" variant="secondary">
              <Filter aria-hidden />
              {COMUN.filtros.aplicar}
            </Button>
          </form>
          <Suspense
            key={`${p.vista}?${p.api}`}
            fallback={<TableSkeleton columns={texto.columnas[p.vista]} label={texto.cargando} rows={8} />}
          >
            <ReportResults type={p.vista} query={p.api} />
          </Suspense>
        </Card>
      )}
    </div>
  );
}
