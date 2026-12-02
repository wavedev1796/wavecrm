import { describe, expect, test } from "vitest";
import { actionable, dashboardParams, goalProgress, weightedForecast } from "./dashboard-query";

// 2 dic 2026, 03:00 UTC: en Ecuador todavía es 1 de diciembre.
const NOW = Date.parse("2026-12-02T03:00:00.000Z");

describe("dashboardParams", () => {
  test.each([
    [{}, { periodo: "mes", from: "2026-12-01", to: "2026-12-01" }],
    [{ periodo: "anterior" }, { periodo: "anterior", from: "2026-11-01", to: "2026-11-30" }],
    [{ periodo: "90dias" }, { periodo: "90dias", from: "2026-09-03", to: "2026-12-01" }],
    [
      { periodo: "personalizado", from: "2026-10-05", to: "2026-10-20" },
      { periodo: "personalizado", from: "2026-10-05", to: "2026-10-20" },
    ],
    [{ periodo: "personalizado", from: "ayer" }, { periodo: "personalizado", from: "2026-12-01", to: "2026-12-01" }],
    [{ periodo: "personalizado", from: "2026-02-31", to: "2026-03-01" }, { from: "2026-12-01", to: "2026-12-01" }],
    [{ periodo: "otro", from: "2020-01-01" }, { periodo: "mes", from: "2026-12-01", to: "2026-12-01" }],
  ])("%o", (raw, expected) => {
    expect(dashboardParams(raw, NOW)).toMatchObject(expected);
  });

  test("en enero, el mes anterior es diciembre del año pasado", () => {
    expect(dashboardParams({ periodo: "anterior" }, Date.parse("2027-01-15T12:00:00Z"))).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  test("conserva el vendedor e ignora parámetros repetidos", () => {
    expect(dashboardParams({ ownerId: "u1" }, NOW).ownerId).toBe("u1");
    expect(dashboardParams({ ownerId: ["u1", "u2"] }, NOW).ownerId).toBe("");
  });
});

test("el pronóstico pondera cada etapa del embudo visible", () => {
  expect(
    weightedForecast([
      { subtotal: "1000.00", probability: 15 },
      { subtotal: "200.50", probability: 50 },
    ]),
  ).toBeCloseTo(250.25);
  expect(weightedForecast([])).toBe(0);
});

test("la meta suma el equipo o solo el vendedor elegido, sin dividir por cero", () => {
  const goals = {
    rows: [
      { userId: "u1", user: "Ana", goalAmount: "1000.00", wonSubtotal: "250.00" },
      { userId: "u2", user: "Luis", goalAmount: null, wonSubtotal: "50.00" },
    ],
  };
  expect(goalProgress(goals, "")).toMatchObject({ goal: 1000, won: 300, ratio: 0.3 });
  expect(goalProgress(goals, "u1")).toMatchObject({ goal: 1000, won: 250, ratio: 0.25 });
  expect(goalProgress(goals, "u2")).toMatchObject({ goal: 0, won: 50, ratio: null });
});

test("pendientes accionables: vencidas y de hoy en Ecuador, las más antiguas primero", () => {
  const rows = actionable(
    [
      { id: "mañana", dueAt: "2026-12-02T05:00:00.000Z" },
      { id: "hoy", dueAt: "2026-12-02T04:59:00.000Z" },
      { id: "sin fecha", dueAt: null },
      { id: "vencida", dueAt: "2026-12-01T04:59:00.000Z" },
    ],
    NOW,
  );
  expect(rows.map((row) => [row.id, row.overdue])).toEqual([
    ["vencida", true],
    ["hoy", false],
  ]);
});
