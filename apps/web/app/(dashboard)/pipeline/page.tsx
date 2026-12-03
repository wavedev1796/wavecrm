import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { currentUser } from "@/lib/server-data";
import { PipelineBoard } from "../../../features/pipeline/pipeline-board";
import { PipelineSettings } from "../../../features/pipeline/pipeline-settings";
import { assignableOwners, dealFormOptions, get } from "../../../features/pipeline/data";
import type { Board } from "../../../features/pipeline/types";

export default async function PipelinePage({
  searchParams,
}: Readonly<{
  searchParams?: Promise<{ pipelineId?: string; channel?: string; priority?: string; approval?: string }>;
}>) {
  try {
    const params = await searchParams;
    const search = new URLSearchParams();
    if (params?.pipelineId) search.set("pipelineId", params.pipelineId);
    if (params?.channel) search.set("channel", params.channel);
    if (params?.priority) search.set("priority", params.priority);
    if (params?.approval) search.set("approval", params.approval);
    const query = search.size ? "?" + search.toString() : "";
    // En paralelo: sin pipelineId el API abre el principal. Sin pipelines, el 404 del tablero no importa.
    const [options, board, me] = await Promise.allSettled([
      dealFormOptions(),
      get<Board>("/deals/board" + query),
      currentUser(),
    ]);
    if (options.status === "rejected") throw options.reason;
    // P11: lo que el API niega a un VENDEDOR (403) no se le muestra. Si no se sabe el rol, se asume VENDEDOR.
    const user = me.status === "fulfilled" ? me.value : null;
    const isAdmin = user?.role === "ADMIN";
    if (!options.value.pipelines.length)
      return (
        <div className="pipeline-page">
          <Alert tone="note">
            Crea tu primer pipeline y agrega sus etapas para comenzar.
          </Alert>
          <PipelineSettings pipelines={[]} pipelineId="" isAdmin={isAdmin} />
        </div>
      );
    if (board.status === "rejected") throw board.reason;
    return (
      <PipelineBoard
        key={board.value.pipeline.id}
        {...board.value}
        {...options.value}
        users={assignableOwners(options.value.users, user)}
        isAdmin={isAdmin}
        filters={{ channel: params?.channel ?? "", priority: params?.priority ?? "", approval: params?.approval ?? "" }}
      />
    );
  } catch (error) {
    unstable_rethrow(error);
    return (
      <div className="pipeline-page">
        <Alert tone="error">
          No pudimos cargar el pipeline y sus opciones. Intenta de nuevo en un
          momento.
        </Alert>
        <Link className="button button--secondary" href="/pipeline">
          Volver a cargar
        </Link>
      </div>
    );
  }
}
