"use client";

import { Button } from "@/components/ui/button";

export function ReportActions({
  rows,
}: Readonly<{ rows: Record<string, unknown>[] }>) {
  function csv() {
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const quote = (value: unknown) =>
      `"${String(value ?? "").replaceAll('"', '""')}"`;
    const content = [
      columns.map(quote).join(","),
      ...rows.map((row) => columns.map((key) => quote(row[key])).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "wave-crm-reporte.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="report-actions">
      <Button type="button" variant="secondary" onClick={csv}>
        Exportar CSV
      </Button>
      <Button type="button" variant="secondary" onClick={() => window.print()}>
        Guardar como PDF
      </Button>
    </div>
  );
}
