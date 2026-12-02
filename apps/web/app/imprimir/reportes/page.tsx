import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { MARCA } from "@/content/comun";
import { REPORTES as texto } from "@/content/reportes";
import { PrintButton } from "@/features/reportes/print-button";
import { isReportType, reportParams } from "@/features/reportes/report-query";
import { type Report, ReportTable } from "@/features/reportes/report-table";
import { apiError, authenticatedApi } from "@/lib/authenticated-api";

type Params = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = { title: texto.documento.pestana };

/**
 * PDF editorial de un reporte (CRM-34): documento A4 que el navegador guarda como PDF.
 * Pide al API la misma tabla que la pantalla, con los mismos filtros y el mismo alcance por rol.
 */
export default async function ImprimirReportePage({ searchParams }: { searchParams: Params }) {
  const p = reportParams(await searchParams);
  if (!isReportType(p.vista)) notFound();
  const response = await authenticatedApi(`/analytics/reports/${p.vista}?${p.api}`);
  if (!response.ok)
    return (
      <main className="report-doc">
        <Alert tone="error">{await apiError(response)}</Alert>
      </main>
    );
  const report = (await response.json()) as Report;
  return (
    <main className="report-doc">
      <PrintButton label={texto.documento.imprimir} />
      <article className="report-doc__sheet">
        <header className="report-doc__head">
          {/* El PDF lleva el logo como imagen: la máscara CSS de .brand-logo no siempre se imprime. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-wave.svg" alt={MARCA.titulo} width={102} height={48} />
          <div>
            <h1>{report.title}</h1>
            <p>
              {texto.documento.generado} {report.generatedAt} · {texto.documento.zona}
            </p>
          </div>
        </header>
        <section className="report-doc__filters" aria-label={texto.documento.filtros}>
          <ul>
            {report.filters.map((filter) => (
              <li key={filter}>{filter}</li>
            ))}
          </ul>
          <p>{texto.importes}</p>
        </section>
        <ReportTable report={report} empty={texto.vacio} />
        <footer className="report-doc__foot">{texto.documento.pie}</footer>
      </article>
    </main>
  );
}
