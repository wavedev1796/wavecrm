"use client";

import { useActionState } from "react";
import { Save, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveGoalAction, type GoalActionState } from "./actions";

export function GoalForm({
  userId,
  name,
  year,
  month,
  amount,
}: Readonly<{
  userId: string;
  name: string;
  year: number;
  month: number;
  amount: string | null;
}>) {
  const initialState: GoalActionState = {};
  const [state, action, pending] = useActionState(saveGoalAction, initialState);
  return (
    <form action={action} className="goal-edit-row">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="month" value={month} />
      <span className="goal-edit-user">
        <span className="goal-edit-user-icon"><UserRound aria-hidden /></span>
        <strong>{name}</strong>
      </span>
      <label>
        <span className="sr-only">Meta de {name} (USD)</span>
        <Input
          name="amount"
          inputMode="decimal"
          defaultValue={amount ?? ""}
          placeholder="Sin meta"
          aria-label={`Meta de ${name} en USD`}
        />
      </label>
      <Button type="submit" variant="primary" disabled={pending}>
        <Save aria-hidden />
        {pending ? "Guardando…" : "Guardar"}
      </Button>
      {state.error && <small className="form-error">{state.error}</small>}
      {state.saved && <small className="form-success">Meta guardada.</small>}
    </form>
  );
}
