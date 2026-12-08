import type { DayData, Stats } from "./types";

/** The month's to-do numbers; a day "counts" when it had tasks. */
export function computeStats(days: DayData[]): Stats {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const withTasks = sorted.filter((d) => d.total > 0);
  const doneTotal = withTasks.reduce((s, d) => s + d.done, 0);
  const taskTotal = withTasks.reduce((s, d) => s + d.total, 0);

  const wd = Array.from({ length: 7 }, (_, i) => {
    const ds = withTasks.filter((d) => (new Date(d.date + "T00:00:00Z").getUTCDay() + 6) % 7 === i);
    const t = ds.reduce((s, d) => s + d.total, 0);
    return { rate: t ? ds.reduce((s, d) => s + d.done, 0) / t : 0 };
  });
  const bestDay = withTasks.reduce<DayData | null>((b, d) => (!b || d.done > b.done ? d : b), null);

  return { doneTotal, taskTotal, rate: taskTotal ? doneTotal / taskTotal : 0, byWeekday: wd, bestDay };
}
