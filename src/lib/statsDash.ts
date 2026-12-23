import { addDays, mondayOf } from "./dates";
import { wordById } from "./emotions";
import type { DayPoint, Metric, MonthPoint } from "./growth";

/**
 * The stats dashboard's numbers, kept apart from React: chart buckets by day, week or month, a tidy y axis,
 * heat levels, and the month's feelings and words. Pure.
 */

export type Grain = "day" | "week" | "month";
export type Bucket = { key: string; value: number };
export const WEEKS = 8;

/**
 * One value per day of the month up to `last`, per week for the eight weeks ending with `last`'s week, or per month.
 * `start` is the first day anything was recorded: days, weeks and months wholly before it are before the user started,
 * not days off, so they are left out (and so left out of any average taken over the buckets).
 */
export function buckets(daily: readonly DayPoint[], months: readonly MonthPoint[], metric: Metric, grain: Grain, ym: string, last: string, start: string | null = null): Bucket[] {
  if (grain === "month") return months.filter((m) => !start || m.ym >= start.slice(0, 7)).map((m) => ({ key: m.ym, value: m[metric] }));
  if (grain === "day") return daily.filter((d) => d.date.startsWith(ym) && d.date <= last && (!start || d.date >= start)).map((d) => ({ key: d.date, value: d[metric] }));
  const end = mondayOf(last);
  return Array.from({ length: WEEKS }, (_, i) => {
    const from = addDays(end, -7 * (WEEKS - 1 - i)), to = addDays(from, 7);
    return { key: from, value: daily.filter((d) => d.date >= from && d.date < to && d.date <= last).reduce((s, d) => s + d[metric], 0) };
  }).filter((b) => !start || addDays(b.key, 7) > start);
}

/** Days of a month counted for its daily average: from `start` when the user began that month, none if they began after it. */
export function daysCounted(ym: string, monthDays: number, start: string | null): number {
  if (!start || start.slice(0, 7) < ym) return monthDays;
  if (start.slice(0, 7) > ym) return 0;
  return monthDays - Number(start.slice(8)) + 1;
}

/** A y axis that ends on a round number: `step` from 1, 2, 2.5 or 5 times a power of ten, at most `ticks` steps. */
export function niceScale(max: number, ticks = 4, whole = true) {
  if (!(max > 0)) return { top: whole ? ticks : 1, step: whole ? 1 : 0.25 };
  const raw = max / ticks, pow = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  if (whole) step = Math.max(1, Math.ceil(step));
  return { top: step * Math.ceil(max / step), step };
}

/** 0 for nothing done (or nothing planned), then 1 to 4 by quarters of the to-dos done. */
export const heatLevel = (done: number, total: number) => (total <= 0 || done <= 0 ? 0 : Math.min(4, Math.ceil((done / total) * 4)));

/** A weekday's rate as a shade: the lightest below half, the deepest at 80% and over. */
export const rateLevel = (rate: number) => (rate >= 0.8 ? 4 : rate >= 0.65 ? 3 : rate >= 0.5 ? 2 : 1);

export type EmoDay = { date: string; ids: string[] };
export type Share = { id: string; n: number };

/** How often each family of feeling was picked in the month (each word counts once), the biggest first; past `top`, the rest are summed under "other". */
export function familyShares(days: readonly EmoDay[], ym: string, top = 5): { days: number; picks: number; families: Share[]; other: number } {
  const month = days.filter((d) => d.date.startsWith(ym) && d.ids.length > 0);
  const by = new Map<string, number>();
  for (const d of month) for (const id of d.ids) { const f = wordById(id)?.family; if (f) by.set(f, (by.get(f) ?? 0) + 1); }
  const all = [...by].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
  const families = all.slice(0, top);
  return { days: month.length, picks: all.reduce((s, f) => s + f.n, 0), families, other: all.slice(top).reduce((s, f) => s + f.n, 0) };
}

/** The month's most picked words, the most first. */
export function topWords(days: readonly EmoDay[], ym: string, n = 10): Share[] {
  const by = new Map<string, number>();
  for (const d of days) if (d.date.startsWith(ym)) for (const id of d.ids) if (wordById(id)) by.set(id, (by.get(id) ?? 0) + 1);
  return [...by].map(([id, c]) => ({ id, n: c })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id)).slice(0, n);
}
