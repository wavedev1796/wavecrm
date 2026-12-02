import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { PIPELINE } from "@/content/pipeline";
import { REPORTES } from "@/content/reportes";
import { apiError, authenticatedApi } from "@/lib/authenticated-api";
import { isReportType, reportParams } from "@/features/reportes/report-query";

type Context = { params: Promise<{ type: string }> };

/** CSV de un reporte (CRM-34): lo arma el API; la web solo agrega la sesión y reenvía tipo y nombre. */
export async function GET(request: Request, { params }: Context) {
  const { type } = await params;
  if (!isReportType(type)) return NextResponse.json({ error: REPORTES.exportar.errorCsv }, { status: 404 });
  const { api } = reportParams(Object.fromEntries(new URL(request.url).searchParams));
  try {
    const response = await authenticatedApi(`/analytics/reports/${type}/export.csv?${api}`);
    if (!response.ok) return NextResponse.json({ error: await apiError(response) }, { status: response.status });
    const headers = new Headers();
    for (const name of ["content-type", "content-disposition"]) {
      const value = response.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(response.body, { headers });
  } catch (error) {
    unstable_rethrow(error);
    return NextResponse.json({ error: PIPELINE.connection }, { status: 502 });
  }
}
