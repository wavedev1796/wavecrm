"use client";

import { CircleAlert, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DASHBOARD } from "@/content/dashboard";

/** Error de un bloque del Dashboard: vuelve a pedir los datos sin perder los filtros de la URL. */
export function RetryAlert({ title, detail }: Readonly<{ title: string; detail?: string }>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="dash-error" role="alert">
      <CircleAlert aria-hidden />
      <p>
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </p>
      <Button variant="secondary" loading={pending} onClick={() => startTransition(() => router.refresh())}>
        {!pending && <RotateCw aria-hidden />}
        {pending ? DASHBOARD.error.reintentando : DASHBOARD.error.reintentar}
      </Button>
    </div>
  );
}
