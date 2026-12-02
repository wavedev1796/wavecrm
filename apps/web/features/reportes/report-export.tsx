"use client";

import { Download, FileText } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { REPORTES } from "@/content/reportes";

/**
 * CSV: lo genera el API (BOM, filtros, sanitización) y llega por /api/reportes para llevar la sesión.
 * Se descarga con fetch para mostrar el progreso sin bloquear la página.
 * PDF: el documento editorial se abre en otra pestaña y lanza el diálogo de impresión.
 */
export function ReportExport({ type, query }: Readonly<{ type: string; query: string }>) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function downloadCsv() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/reportes/${type}?${query}`);
      if (!response.ok || !response.headers.get("content-type")?.includes("text/csv")) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? REPORTES.exportar.errorCsv);
        return;
      }
      const name =
        /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ??
        `wave-crm-${type}.csv`;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(REPORTES.exportar.errorCsv);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="report-export">
      <div className="report-actions">
        <Button type="button" variant="secondary" loading={loading} onClick={downloadCsv}>
          {!loading && <Download aria-hidden />}
          {loading ? REPORTES.exportar.generandoCsv : REPORTES.exportar.csv}
        </Button>
        <a
          className="button button--secondary"
          href={`/imprimir/reportes?vista=${type}&${query}`}
          target="_blank"
          rel="noopener"
        >
          <FileText aria-hidden />
          {REPORTES.exportar.pdf}
        </a>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
