import { Clock3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { TIMELINE } from "@/content/timeline";
import { NoteForm } from "../timeline/note-form";
import { TimelineList } from "../timeline/timeline-list";
import type { Member, TimelineResult } from "../timeline/types";
import { DealActivity } from "./activity-actions";
import type { DealDetail } from "./types";

/** Actividades, notas, cambios de etapa y eventos del negocio, del más reciente al más antiguo (los ordena el API). */
export function DealTimeline({
  deal,
  timeline,
  members,
}: Readonly<{ deal: DealDetail; timeline: TimelineResult; members: Member[] }>) {
  return (
    <Card className="contact-related deal-timeline">
      <header className="deal-timeline-heading">
        <h3>
          <Clock3 aria-hidden />
          {TIMELINE.titulo}
        </h3>
        {/* Sin acceso al historial, registrar sigue: no depende de poder leer lo anterior. */}
        <DealActivity deal={deal} owners={members} />
      </header>
      <div className="deal-timeline-columns">
        <section className="deal-timeline-note" aria-label={TIMELINE.notas.titulo}>
          <NoteForm kind="deals" id={deal.id} members={members} />
        </section>
        <section className="deal-timeline-recent" aria-label={TIMELINE.actividadReciente}>
          <TimelineList kind="deals" id={deal.id} initial={timeline} members={members} previewTitle={TIMELINE.actividadReciente} />
        </section>
      </div>
    </Card>
  );
}
