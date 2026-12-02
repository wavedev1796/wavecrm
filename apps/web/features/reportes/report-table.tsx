import { Table } from "@/components/ui/table";
import { formatMoney } from "@/lib/format";
import type { ReportType } from "./report-query";

type Kind = "money" | "number" | "percent";
type Cell = string | number | null;
/** Respuesta de GET /analytics/reports/:type; el CSV del API serializa estas mismas filas. */
export type Report = {
  type: ReportType;
  title: string;
  filters: string[];
  generatedAt: string;
  timezone: string;
  columns: { label: string; kind?: Kind }[];
  rows: Cell[][];
  totals: Cell[][];
};

const show = (value: Cell, kind: Kind | undefined, blank: string) => {
  if (value == null) return blank;
  if (kind === "money") return formatMoney(value);
  if (kind === "percent") return `${Number(value).toLocaleString("es-EC", { maximumFractionDigits: 2 })} %`;
  if (kind === "number") return Number(value).toLocaleString("es-EC");
  return String(value);
};

/** La misma tabla en pantalla y en el PDF: los totales salen del API, no se recalculan aquí. */
export function ReportTable({ report, empty }: Readonly<{ report: Report; empty: string }>) {
  const num = (i: number) => (report.columns[i]?.kind ? "is-num" : undefined);
  const cells = (row: Cell[], blank: string, from = 0) =>
    row.slice(from).map((value, at) => {
      const i = from + at;
      // ponytail: el índice es la identidad de la columna; las filas no se reordenan en cliente.
      return (
        <td key={i} className={num(i)}>
          {show(value, report.columns[i]?.kind, blank)}
        </td>
      );
    });
  // La etiqueta del total ocupa también las columnas vacías que la siguen.
  const totalRow = (row: Cell[]) => {
    const next = row.findIndex((value, i) => i > 0 && value != null);
    const span = next === -1 ? row.length : next;
    return [
      <td key={0} colSpan={span}>
        {row[0]}
      </td>,
      ...cells(row, "", span),
    ];
  };
  return (
    <Table className="report-table">
      <thead>
        <tr>
          {report.columns.map((column, i) => (
            <th key={column.label} scope="col" className={num(i)}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {report.rows.map((row, i) => (
          <tr key={i}>{cells(row, "—")}</tr>
        ))}
        {!report.rows.length && (
          <tr>
            <td colSpan={report.columns.length} className="report-empty">
              {empty}
            </td>
          </tr>
        )}
      </tbody>
      {report.rows.length > 0 && (
        <tfoot>
          {report.totals.map((row, i) => (
            <tr key={i}>{totalRow(row)}</tr>
          ))}
        </tfoot>
      )}
    </Table>
  );
}
