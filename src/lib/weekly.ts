/**
 * "Every week": plan blocks that come back on the same weekday at the same time (exercise Mon/Wed/Fri 7:00). Each row is
 * one weekday; the plan screen puts a week's worth in with one press. Pure.
 */
import { addDays, dow } from "./dates";
import { sameTitle } from "./weekPlan";

/** dow: 0 = Sunday … 6 = Saturday, as `dow()` gives it. */
export type WeeklyRow = { id: number; title: string; dow: number; startMin: number; endMin: number };
export type WeeklyCreate = Omit<WeeklyRow, "id">;
/** Per user, a loose guard against abuse. */
export const WEEKLY_MAX = 60;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const minute = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 24 * 60;

export function parseWeekly(b: unknown): Result<WeeklyCreate> {
  if (!b || typeof b !== "object") return { ok: false, error: "bad body" };
  const o = b as Record<string, unknown>;
  const title = typeof o.title === "string" ? o.title.trim().slice(0, 200) : "";
  if (!title) return { ok: false, error: "bad title" };
  if (!Number.isInteger(o.dow) || (o.dow as number) < 0 || (o.dow as number) > 6) return { ok: false, error: "bad dow" };
  if (!minute(o.startMin) || !minute(o.endMin) || (o.endMin as number) <= (o.startMin as number)) return { ok: false, error: "bad time" };
  return { ok: true, value: { title, dow: o.dow as number, startMin: o.startMin as number, endMin: o.endMin as number } };
}

type Block = { title: string; date: string; startMin: number; endMin: number; allDay?: boolean };

/** The template a block came from: the same title, weekday and start. */
export const templateOf = (rows: readonly WeeklyRow[], e: Block) =>
  rows.find((r) => r.dow === dow(e.date) && r.startMin === e.startMin && sameTitle(r.title, e.title)) ?? null;

/** Its day in the week that starts on Monday `monday`. */
export const dateIn = (r: Pick<WeeklyRow, "dow">, monday: string) => addDays(monday, (r.dow + 6) % 7);

/** Templates with the same title and time, as one line: "Exercise, Mon Wed Fri, 7:00–8:00". Weekdays Monday first. */
export function groupWeekly(rows: readonly WeeklyRow[]) {
  const out: { key: string; title: string; startMin: number; endMin: number; dows: number[]; rows: WeeklyRow[] }[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.startMin === r.startMin && x.endMin === r.endMin && sameTitle(x.title, r.title));
    if (g) { g.rows.push(r); g.dows.push(r.dow); } else out.push({ key: `${r.title.trim().toLowerCase()}|${r.startMin}|${r.endMin}`, title: r.title, startMin: r.startMin, endMin: r.endMin, dows: [r.dow], rows: [r] });
  }
  const mon = (d: number) => (d + 6) % 7;
  for (const g of out) { g.dows.sort((a, b) => mon(a) - mon(b)); g.rows.sort((a, b) => mon(a.dow) - mon(b.dow)); }
  return out.sort((a, b) => a.startMin - b.startMin || a.title.localeCompare(b.title));
}

/**
 * What putting the templates into the week would do: `add` the ones not there yet (no plan block with that title on that
 * day) whose time is free, and `clash` those whose time another timed event already takes.
 */
export function weekFill<E extends Block>(rows: readonly WeeklyRow[], events: readonly E[], monday: string, isPlanBlock: (e: E) => boolean) {
  const add: (WeeklyCreate & { date: string })[] = [], clash: (WeeklyCreate & { date: string })[] = [];
  let there = 0;
  for (const r of rows) {
    const date = dateIn(r, monday);
    const day = events.filter((e) => e.date === date && !e.allDay);
    if (day.some((e) => isPlanBlock(e) && sameTitle(e.title, r.title))) { there++; continue; }
    const item = { title: r.title, dow: r.dow, startMin: r.startMin, endMin: r.endMin, date };
    (day.some((e) => e.startMin < r.endMin && r.startMin < e.endMin) ? clash : add).push(item);
  }
  return { add, clash, there };
}
