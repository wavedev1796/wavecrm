import { Alert } from "@/components/ui/alert";
import { REPORTES } from "@/content/reportes";
import { apiError, authenticatedApi } from "@/lib/authenticated-api";
import { ReportExport } from "./report-export";
import type { ReportType } from "./report-query";
import { type Report, ReportTable } from "./report-table";

/** Tabla del reporte. Si el API la rechaza (límite de filas, vendedor ajeno) se muestra su motivo. */
export async function ReportResults({ type, query }: Readonly<{ type: ReportType; query: string }>) {
  const response = await authenticatedApi(`/analytics/reports/${type}?${query}`);
  if (!response.ok) return <Alert tone="error">{await apiError(response)}</Alert>;
  const report = (await response.json()) as Report;
  return (
    <>
      <div className="report-toolbar">
        <p>
          {REPORTES.importes} {REPORTES.exportar.filas(report.rows.length)}
        </p>
        <ReportExport type={type} query={query} />
      </div>
      <ReportTable report={report} empty={REPORTES.vacio} />
    </>
  );
}
