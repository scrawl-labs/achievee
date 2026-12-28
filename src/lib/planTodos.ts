import type { NativeEventRow } from "./nativeEvents";
import type { TodoRow } from "./todos";
import { sameTitle } from "./weekPlan";

type At = { date: string; title: string };
export type PlanTodoStep =
  | { kind: "none" }
  | { kind: "add"; date: string; text: string }
  | { kind: "move"; id: number; date: string; text?: string };

/** A timed plan block keeps a to-do on its day (an appointment or an all-day event does not). */
export const keepsTodo = (e: Pick<NativeEventRow, "kind" | "allDay">) => e.kind === "plan" && !e.allDay;

/**
 * What a plan block's to-do needs after the block was made or changed, so the day's to-do list always holds it:
 * nothing when its day already has a to-do with its title; the to-do it was dragged from (`from`), or the one it had on
 * its old day under its old title, follows it; otherwise a new one.
 */
export function planTodoStep({ before, after, from, onAfter, onBefore }: {
  before: At | null; after: At; from?: number; onAfter: readonly TodoRow[]; onBefore: readonly TodoRow[];
}): PlanTodoStep {
  if (onAfter.some((x) => sameTitle(x.text, after.title))) return { kind: "none" };
  if (from !== undefined) return { kind: "move", id: from, date: after.date };
  if (before && (before.date !== after.date || !sameTitle(before.title, after.title))) {
    const mine = onBefore.filter((x) => sameTitle(x.text, before.title));
    const old = mine.find((x) => !x.done) ?? mine[0];
    if (old) return { kind: "move", id: old.id, date: after.date, ...(sameTitle(before.title, after.title) ? {} : { text: after.title }) };
  }
  return { kind: "add", date: after.date, text: after.title };
}
