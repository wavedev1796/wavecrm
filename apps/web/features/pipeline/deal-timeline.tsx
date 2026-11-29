import { Layers3, PencilLine } from "lucide-react";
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
        <div className="deal-timeline-title">
          <span className="deal-timeline-title-icon"><Layers3 aria-hidden /></span>
          <div>
            <h3>{TIMELINE.titulo}</h3>
            <p>{TIMELINE.descripcionFicha}</p>
          </div>
        </div>
        {/* Sin acceso al historial, registrar sigue: no depende de poder leer lo anterior. */}
        <DealActivity deal={deal} owners={members} />
      </header>
      <div className="deal-timeline-columns">
        <section className="deal-timeline-note" aria-label={TIMELINE.notas.titulo}>
          <header className="deal-timeline-note-heading">
            <span><PencilLine aria-hidden /></span>
            <div>
              <h4>{TIMELINE.notas.titulo}</h4>
              <p>{TIMELINE.descripcionNota}</p>
            </div>
          </header>
          <NoteForm kind="deals" id={deal.id} members={members} hideTitle placeholder={TIMELINE.notas.placeholder} decoratedMentions />
        </section>
        <section className="deal-timeline-recent" aria-label={TIMELINE.actividadReciente}>
          <TimelineList kind="deals" id={deal.id} initial={timeline} members={members} previewTitle={TIMELINE.actividadReciente} />
        </section>
      </div>
    </Card>
  );
}
