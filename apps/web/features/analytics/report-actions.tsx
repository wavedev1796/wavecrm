"use client";

import { Button } from "@/components/ui/button";

/** Resumen de CRM-32: se imprime tal cual. Los CSV de reportes los genera el API (CRM-34). */
export function ReportActions() {
  return (
    <div className="report-actions">
      <Button type="button" variant="secondary" onClick={() => window.print()}>
        Guardar como PDF
      </Button>
    </div>
  );
}
