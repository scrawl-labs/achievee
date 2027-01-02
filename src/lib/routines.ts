/**
 * Routines: something done on set weekdays over a stretch of days ("English, Mon Wed Fri 7:00–8:00", "Gym, Tue Wed Fri Sat").
 * With a time it lands on the calendar as a plan block (which keeps its to-do, like any plan block); without one it lands in
 * that day's to-dos, to be given a time by hand (time-boxing). Each (routine, day) is put in once: a day deleted by hand
 * stays deleted. Pure.
 */
import { addDays, dow, isYmd } from "./dates";

/** dows: 0 = Sunday … 6 = Saturday, as `dow()` gives it. No time: startMin = endMin = -1. until: "" = no end. */
export type RoutineRow = { id: number; title: string; dows: number[]; startMin: number; endMin: number; from: string; until: string };
export type RoutineInput = Omit<RoutineRow, "id">;
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Per user, a loose guard against abuse. */
export const ROUTINE_MAX = 40;
/** How far ahead routines are put in: far enough for any view (a month, the plan's next week), no further. */
export const FILL_AHEAD_DAYS = 62;
export const ROUTINE_TITLE_MAX = 200;

export const timed = (r: Pick<RoutineRow, "startMin">) => r.startMin >= 0;
const minute = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 24 * 60;

export function parseRoutine(b: unknown): Result<RoutineInput> {
  if (!b || typeof b !== "object") return { ok: false, error: "bad body" };
  const o = b as Record<string, unknown>;
  const title = typeof o.title === "string" ? o.title.trim().slice(0, ROUTINE_TITLE_MAX) : "";
  if (!title) return { ok: false, error: "bad title" };
  if (!Array.isArray(o.dows) || o.dows.length === 0 || !o.dows.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return { ok: false, error: "bad dows" };
  const dows = [...new Set(o.dows as number[])].sort((a, b) => a - b);
  let startMin = -1, endMin = -1;
  if (o.startMin !== undefined && o.startMin !== null && o.startMin !== -1) {
    if (!minute(o.startMin) || !minute(o.endMin) || (o.endMin as number) <= (o.startMin as number)) return { ok: false, error: "bad time" };
    startMin = o.startMin as number; endMin = o.endMin as number;
  }
  if (!isYmd(o.from)) return { ok: false, error: "bad from" };
  const until = o.until === undefined || o.until === null || o.until === "" ? "" : o.until;
  if (until !== "" && (!isYmd(until) || until < o.from)) return { ok: false, error: "bad until" };
  return { ok: true, value: { title, dows, startMin, endMin, from: o.from, until } };
}

/** Whether the routine is on for `date` (its weekday, inside its stretch). */
export const isOn = (r: Pick<RoutineRow, "dows" | "from" | "until">, date: string) =>
  date >= r.from && (r.until === "" || date <= r.until) && r.dows.includes(dow(date));

/** The days in [from, to] (inclusive) the routine is on. */
export function daysOn(r: Pick<RoutineRow, "dows" | "from" | "until">, from: string, to: string): string[] {
  const out: string[] = [];
  const a = from > r.from ? from : r.from, b = r.until !== "" && r.until < to ? r.until : to;
  for (let d = a; d <= b; d = addDays(d, 1)) if (r.dows.includes(dow(d))) out.push(d);
  return out;
}

/**
 * The days to put in for a read of [from, to]: never before `floor` (the day it was made or last changed, so the past is left
 * alone) nor before yesterday, and never more than FILL_AHEAD_DAYS past today.
 */
export function fillWindow(from: string, to: string, today: string, floor: string): [string, string] | null {
  const lo = [from, floor, addDays(today, -1)].reduce((a, b) => (a > b ? a : b));
  const cap = addDays(today, FILL_AHEAD_DAYS);
  const hi = to < cap ? to : cap;
  return lo <= hi ? [lo, hi] : null;
}

/** "월·수·금" / "매일" / "평일" / "주말": weekdays Monday first. `short(d)` names one weekday. */
export function dowsText(dows: readonly number[], short: (d: number) => string, words: { every: string; weekdays: string; weekend: string }, sep = "·"): string {
  const set = new Set(dows);
  if (set.size === 7) return words.every;
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return words.weekdays;
  if (set.size === 2 && set.has(0) && set.has(6)) return words.weekend;
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d)).map(short).join(sep);
}

/** Days left until it ends, counting today (0 once it has ended; null when it has no end). */
export const daysLeft = (r: Pick<RoutineRow, "until">, today: string) =>
  r.until === "" ? null : Math.max(0, Math.round((Date.parse(`${r.until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5) + 1);

/** Over (its last day is behind us): kept in the list, greyed, until deleted. */
export const isOver = (r: Pick<RoutineRow, "until">, today: string) => r.until !== "" && r.until < today;
