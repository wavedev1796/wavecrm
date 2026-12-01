import { describe, expect, it } from "vitest";
import { validateDeal } from "./deal-validation";
import { emptyDeal } from "./types";

describe("CRM-106 negocio", () => {
  it("acepta monto estimado vacío cuando el negocio nuevo tiene canal y fecha", () => {
    const errors = validateDeal({
      ...emptyDeal,
      title: "Oportunidad",
      value: "",
      pipelineId: "pipeline-1",
      stageId: "stage-1",
      contactId: "contact-1",
      channel: "WHATSAPP",
    });
    expect(errors).toEqual({});
  });

  it("mantiene editable un negocio histórico que todavía no tiene canal", () => {
    const errors = validateDeal({
      ...emptyDeal,
      title: "Negocio antiguo",
      pipelineId: "pipeline-1",
      stageId: "stage-1",
      contactId: "contact-1",
    }, false);
    expect(errors.channel).toBeUndefined();
  });
});
