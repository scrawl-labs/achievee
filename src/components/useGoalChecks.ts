"use client";
import { useState } from "react";
import { invalidate, useApi } from "./useApi";

type Check = { goal: number; date: string };
const NONE: Check[] = [];
const key = (goal: number, date: string) => `${goal}|${date}`;

/** The days "keep" goals were done in [from, to], and ticking a day (shown at once, undone if the save fails). `from` null = not needed. */
export function useGoalChecks(from: string | null, to: string) {
  const { data } = useApi<Check[]>(from ? `/api/goal-checks?from=${from}&to=${to}` : null);
  const [over, setOver] = useState<Record<string, boolean>>({}); // ticks not yet back from the server
  const saved = new Set((data ?? NONE).map((c) => key(c.goal, c.date)));
  const has = (goal: number, date: string) => over[key(goal, date)] ?? saved.has(key(goal, date));
  return {
    ready: data !== undefined,
    has,
    /** How many days of `days` the goal was done. */
    count: (goal: number, days: readonly string[]) => days.filter((d) => has(goal, d)).length,
    toggle: async (goal: number, date: string) => {
      const k = key(goal, date), on = !has(goal, date);
      setOver((m) => ({ ...m, [k]: on }));
      const ok = await fetch("/api/goal-checks", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ goal, date, on }) })
        .then((r) => r.ok).catch(() => false);
      if (!ok) setOver((m) => ({ ...m, [k]: !on }));
      invalidate("/api/goal-checks");
    },
  };
}
export type GoalChecks = ReturnType<typeof useGoalChecks>;
