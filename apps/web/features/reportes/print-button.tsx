"use client";

import { Printer } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Abre el diálogo de impresión al cargar (con la fuente lista) y deja el botón por si se cierra. */
export function PrintButton({ label }: Readonly<{ label: string }>) {
  useEffect(() => {
    document.fonts.ready.then(() => window.print());
  }, []);
  return (
    <Button type="button" className="report-doc__print" onClick={() => window.print()}>
      <Printer aria-hidden />
      {label}
    </Button>
  );
}
