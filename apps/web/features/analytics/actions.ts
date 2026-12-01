"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { apiError, authenticatedApi } from "@/lib/authenticated-api";

export type GoalActionState = { error?: string; saved?: boolean };

export async function saveGoalAction(
  _state: GoalActionState,
  form: FormData,
): Promise<GoalActionState> {
  const amount = String(form.get("amount") ?? "").trim();
  const userId = String(form.get("userId") ?? "");
  const year = Number(form.get("year"));
  const month = Number(form.get("month"));
  if (
    !userId ||
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !/^\d+(\.\d{1,2})?$/.test(amount)
  )
    return { error: "Revisa el vendedor, el periodo y el monto de la meta." };
  try {
    const response = await authenticatedApi("/analytics/goals", {
      method: "PUT",
      body: JSON.stringify({ userId, year, month, amount: Number(amount) }),
    });
    if (!response.ok) return { error: await apiError(response) };
    revalidatePath("/configuracion");
    revalidatePath("/dashboard");
    revalidatePath("/pipeline", "layout");
    return { saved: true };
  } catch (error) {
    unstable_rethrow(error);
    return { error: "No pudimos guardar la meta." };
  }
}
