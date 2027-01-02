/**
 * The old "every week" templates (one row per weekday), kept only to move them into routines once (see routines.adoptWeekly).
 * Pure.
 */
import { sameTitle } from "./weekPlan";

/** dow: 0 = Sunday … 6 = Saturday, as `dow()` gives it. */
export type WeeklyRow = { id: number; title: string; dow: number; startMin: number; endMin: number };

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
