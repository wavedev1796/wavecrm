import type { ReportTable } from "./analytics.service";

// CSV Injection (OWASP): una celda de texto que empieza así Excel la ejecuta como fórmula.
// El apóstrofo la vuelve texto solo en el archivo; el dato guardado no cambia.
const FORMULA = /^[=+\-@\t\r]/;
const BOM = String.fromCharCode(0xfeff); // para que Excel abra las tildes en UTF-8

// Con «,» Excel en español abre todo en una columna; misma convención que la plantilla de importación.
const SEPARATOR = ";";

export function csvCell(value: string | number | null) {
  const text = value == null ? "" : String(value);
  const safe = typeof value === "string" && FORMULA.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function reportCsv(report: ReportTable) {
  const lines = [
    ["Reporte", report.title],
    ["Filtros", report.filters.join(" · ")],
    ["Generado", `${report.generatedAt} (${report.timezone})`],
    ["Filas", report.rows.length],
    [],
    report.columns.map((c) => c.label),
    ...report.rows,
    ...report.totals,
  ];
  return BOM + lines.map((line) => line.map(csvCell).join(SEPARATOR)).join("\r\n") + "\r\n";
}
