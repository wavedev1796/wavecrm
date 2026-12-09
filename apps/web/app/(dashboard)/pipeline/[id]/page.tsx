import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { IVA_SUGGESTIONS } from "@wave/shared";
import { Alert } from "@/components/ui/alert";
import { NEGOCIO } from "@/content/pipeline";
import { authenticatedApi } from "@/lib/authenticated-api";
import { appSettings, currentUser } from "@/lib/server-data";
import { loadBilling } from "../../../../features/billing/load";
import { assignableOwners, dealFormOptions } from "../../../../features/pipeline/data";
import { DealDetailTabs } from "../../../../features/pipeline/deal-detail-tabs";
import type { DealDetail } from "../../../../features/pipeline/types";
import { loadTimeline } from "../../../../features/timeline/actions";

export default async function DealPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  // El historial se pide aparte (paginado y con su propio alcance): un 404 suyo no oculta la ficha.
  const [response, me, settings, timeline, billing] = await Promise.all([
    authenticatedApi("/deals/" + encodeURIComponent(id)),
    currentUser(),
    appSettings(),
    loadTimeline("deals", id),
    loadBilling(id),
  ]);
  if (response.status === 404) notFound();
  // Solo un ADMIN reabre o modifica un negocio cerrado; el API lo exige igual (403).
  const canReopen = me?.role === "ADMIN";
  if (!response.ok) return <Alert tone="error">{NEGOCIO.errorCarga}</Alert>;
  const deal = (await response.json()) as DealDetail;
  // Si /settings falla, los productos nuevos arrancan con la primera sugerencia de IVA.
  const taxRate = (settings as { taxRate?: number } | null)?.taxRate;
  let options;
  try {
    options = await dealFormOptions();
  } catch (error) {
    unstable_rethrow(error);
    return <Alert tone="error">{NEGOCIO.errorCarga}</Alert>;
  }
  return (
    <div className="contact-detail-page">
      <Link className="back-link" href={"/pipeline?pipelineId=" + encodeURIComponent(deal.pipelineId)}>
        {NEGOCIO.volver}
      </Link>
      <DealDetailTabs deal={deal} options={{ ...options, users: assignableOwners(options.users, me) }} canReopen={canReopen} canAddPayments={canReopen || deal.ownerId === me?.id} timeline={timeline} billing={billing} members={options.users} defaultTaxRate={taxRate ?? IVA_SUGGESTIONS[0]} />
    </div>
  );
}
