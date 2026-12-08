import { addMonths } from "./dates";

/**
 * Monthly growth: what a month added up to, next to the months before it and everything so far.
 * The point is to show small days adding up, so it only ever counts what was done (never what was missed),
 * picks out what grew, and marks round numbers reached. Pure: no React, no I/O.
 */

export const GROWTH_MONTHS = 6;
export const METRICS = ["todos", "goals", "workouts", "diary", "words", "saved"] as const;
export type Metric = (typeof METRICS)[number];

export type GrowthInput = {
  todos: string[];                               // date of each finished to-do
  goals: string[];                               // period start of each goal reached
  workouts: { date: string; minutes: number }[];
  diary: { date: string; ids: string[] }[];      // days with something written or picked, and that day's emotion words
  savings: { date: string; amount: number }[];
};
export type MonthPoint = Record<Metric, number> & { ym: string; minutes: number };
export type Growth = {
  ym: string;
  months: MonthPoint[];                          // oldest first; the last one is `ym`
  total: Record<Metric, number> & { minutes: number }; // everything up to the end of `ym`
  since: string | null;                          // the first day anything was recorded
  grew: { metric: Metric; diff: number }[];      // what is higher than last month, biggest share first
  milestones: { metric: Metric; at: number }[];  // round totals first reached during `ym`
};

/** Round numbers worth a word, per metric (diary in days, words in distinct words, money in the user's currency units). */
export const MILESTONES: Record<Metric, number[]> = {
  todos: [10, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000],
  goals: [5, 10, 25, 50, 100, 200],
  workouts: [10, 30, 50, 100, 200, 300, 500, 1000],
  diary: [7, 30, 50, 100, 200, 300, 365, 500, 730, 1000],
  words: [10, 20, 30, 50, 75, 100, 150],
  saved: [],                                     // amounts depend on the currency: no fixed round numbers
};

const ymOf = (date: string) => date.slice(0, 7);
const zero = (ym: string): MonthPoint => ({ ym, todos: 0, goals: 0, workouts: 0, minutes: 0, diary: 0, words: 0, saved: 0 });

export function computeGrowth(input: GrowthInput, ym: string, months = GROWTH_MONTHS): Growth {
  const end = `${ym}-31`; // dates are YYYY-MM-DD strings, so this bounds the month from above
  const by = new Map<string, MonthPoint>();
  const at = (date: string) => { const k = ymOf(date); let p = by.get(k); if (!p) by.set(k, (p = zero(k))); return p; };
  let since: string | null = null;
  const seen = (d: string) => { if (since === null || d < since) since = d; };

  for (const d of input.todos) if (d <= end) { at(d).todos++; seen(d); }
  for (const d of input.goals) if (d <= end) { at(d).goals++; seen(d); }
  for (const w of input.workouts) if (w.date <= end) { const p = at(w.date); p.workouts++; p.minutes += w.minutes; seen(w.date); }
  for (const s of input.savings) if (s.date <= end && s.amount > 0) { at(s.date).saved += s.amount; seen(s.date); }
  const known = new Set<string>();
  for (const d of [...input.diary].sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.date > end) continue;
    const p = at(d.date); p.diary++; seen(d.date);
    for (const id of d.ids) if (!known.has(id)) { known.add(id); p.words++; } // a word counts in the month it was first used
  }

  const total = { ...zero(ym) } as Growth["total"] & { ym?: string };
  for (const p of by.values()) for (const k of [...METRICS, "minutes"] as const) total[k] += p[k];
  delete total.ym;

  const list = Array.from({ length: months }, (_, i) => addMonths(`${ym}-01`, i - months + 1).slice(0, 7));
  const series = list.map((k) => by.get(k) ?? zero(k));
  const cur = series[series.length - 1], prev = series[series.length - 2] ?? zero("");

  const grew = METRICS.filter((m) => cur[m] > prev[m])
    .map((m) => ({ metric: m, diff: cur[m] - prev[m], share: prev[m] ? (cur[m] - prev[m]) / prev[m] : Infinity }))
    .sort((a, b) => b.share - a.share || b.diff - a.diff)
    .map(({ metric, diff }) => ({ metric, diff }));

  const milestones: Growth["milestones"] = [];
  for (const m of METRICS) {
    const before = total[m] - cur[m];
    const hit = MILESTONES[m].filter((n) => before < n && total[m] >= n);
    if (hit.length) milestones.push({ metric: m, at: hit[hit.length - 1] }); // only the biggest one crossed
  }

  return { ym, months: series, total, since, grew, milestones };
}
