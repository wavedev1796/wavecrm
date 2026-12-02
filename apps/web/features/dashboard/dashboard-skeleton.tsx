import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DASHBOARD } from "@/content/dashboard";

/** Indicadores y paneles mientras llegan los datos, con las clases del contenido real. */
export function PanelsSkeleton() {
  return (
    <output className="dashboard-page" aria-label={DASHBOARD.cargando}>
      <span className="sr-only">{DASHBOARD.cargando}</span>
      <div className="kpi-grid dash-kpis" aria-hidden>
        {[0, 1, 2, 3].map((n) => (
          <div className="card kpi-card" key={n}>
            <span>
              <Skeleton className="skeleton-text skeleton-text--short" />
            </span>
            <strong>
              <Skeleton className="skeleton-text" />
            </strong>
            <small>
              <Skeleton className="skeleton-text" />
            </small>
          </div>
        ))}
      </div>
      <div className="dash-grid" aria-hidden>
        {[0, 1].map((column) => (
          <div className="dash-col" key={column}>
            {[0, 1].map((n) => (
              <Card className="dash-panel" key={n}>
                <Skeleton className="skeleton-heading" />
                {[0, 1, 2].map((row) => (
                  <div className="skeleton-related-row" key={row}>
                    <Skeleton className="skeleton-summary" />
                    <Skeleton className="skeleton-summary" />
                  </div>
                ))}
              </Card>
            ))}
          </div>
        ))}
      </div>
    </output>
  );
}
