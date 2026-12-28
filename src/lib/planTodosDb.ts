import { addDays } from "./dates";
import { nativeEvents, todos } from "./db";
import type { NativeEventRow } from "./nativeEvents";
import { keepsTodo, planTodoStep } from "./planTodos";

/**
 * Keeps the to-do of a plan block that was just made or changed (`before`: the block before the change). Best effort:
 * the block is already saved, so a failure here only means a to-do to add by hand.
 */
export async function followPlan(user: string, before: NativeEventRow | null, after: NativeEventRow, from?: number): Promise<void> {
  if (!keepsTodo(after)) return;
  try {
    const was = before && keepsTodo(before) ? { date: before.date, title: before.title } : null;
    const onAfter = await todos.range(user, after.date, after.date);
    const onBefore = was && was.date !== after.date ? await todos.range(user, was.date, was.date) : onAfter;
    const step = planTodoStep({ before: was, after: { date: after.date, title: after.title }, from, onAfter, onBefore });
    if (step.kind === "move") {
      const r = await todos.update(user, { id: step.id, date: step.date, ...(step.text ? { text: step.text } : {}) });
      if (r && r !== "full") return;
      if (from === undefined) return; // the old to-do was there but couldn't move (a full day): leave it
      await todos.add(user, { date: after.date, text: after.title });
    } else if (step.kind === "add") await todos.add(user, { date: step.date, text: step.text });
  } catch { /* the block itself is saved */ }
}

/** Every timed plan block on `date` gets its to-do (blocks made before this was kept). Returns how many were added. */
export async function healDay(user: string, date: string): Promise<number> {
  const blocks = (await nativeEvents.range(user, date, addDays(date, 1))).filter((e) => e.date === date && keepsTodo(e));
  if (blocks.length === 0) return 0;
  const have = await todos.range(user, date, date);
  let n = 0;
  const seen = new Set(have.map((x) => x.text.trim().toLowerCase()));
  for (const e of blocks) {
    const k = e.title.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    if (await todos.add(user, { date, text: e.title })) n++;
  }
  return n;
}


