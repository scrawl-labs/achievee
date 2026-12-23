import { addDays } from "./dates";
import { categoryOf } from "./i18n";
import type { MoneyRange } from "./moneyTrend";

/**
 * The month check: is each cost sorted as fixed or variable the way it behaves? Pure.
 * A cost that leaves on about the same day for about the same amount month after month behaves like a fixed cost;
 * a fixed cost that came every month and has not come yet this month is probably just not written down.
 */
export type CheckRow = { id: number; date: string; category: string; memo: string; amount: number };

/** What a run of costs is known by: its memo without case, spaces or punctuation. "" = no usable memo. */
export const memoKey = (memo: string) => memo.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");

/** A run of variable costs that behaves like a fixed one. `ids`: its rows not yet filed as fixed. */
export type Recurring = { key: string; memo: string; category: string; amount: number; day: number; periods: number; ids: number[] };
/** A fixed cost that came in earlier periods and is missing from this one. `date`: where it would have landed. */
export type Missing = { key: string; memo: string; amount: number; day: number; date: string };
/** This period's fixed costs, one line per memo, with last period's amount for the same memo when there was one. */
export type FixedLine = { key: string; memo: string; amount: number; prev: number | null };

const MIN_KEY = 2;          // one letter says too little to match on
const PER_PERIOD = 2;       // more often than twice a period is a habit (coffee), not a bill
const AMOUNT_SLACK = 0.15;  // a bill moves a little (usage, tax); further than this it is a different thing
const DAY_SLACK = 6;        // days around the usual day

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const daysFrom = (from: string, date: string) => Math.round((Date.parse(date) - Date.parse(from)) / 864e5);
const isFixed = (r: CheckRow) => categoryOf(r.category) === "fixed";
const latest = <T extends { date: string; id: number }>(rows: readonly T[]) =>
  rows.reduce((a, b) => (b.date > a.date || (b.date === a.date && b.id > a.id) ? b : a));

type Run = { key: string; rows: CheckRow[]; byPeriod: Map<number, CheckRow[]> };

/** Rows of the given periods grouped by memo key; each row knows which period it fell in. */
function runs(rows: readonly CheckRow[], ranges: readonly MoneyRange[]): Run[] {
  const out = new Map<string, Run>();
  for (const r of rows) {
    const key = memoKey(r.memo);
    const p = ranges.findIndex((g) => r.date >= g.from && r.date < g.to);
    if (key.length < MIN_KEY || p < 0) continue;
    const run: Run = out.get(key) ?? { key, rows: [], byPeriod: new Map() };
    run.rows.push(r);
    run.byPeriod.set(p, [...(run.byPeriod.get(p) ?? []), r]);
    out.set(key, run);
  }
  return [...out.values()];
}

/** Same amount give or take, on about the same day of its period, at most twice a period. */
function steady(run: Run, ranges: readonly MoneyRange[]) {
  if ([...run.byPeriod.values()].some((rs) => rs.length > PER_PERIOD)) return null;
  const amount = median(run.rows.map((r) => r.amount));
  if (run.rows.some((r) => Math.abs(r.amount - amount) > amount * AMOUNT_SLACK)) return null;
  const offsets = [...run.byPeriod.entries()].flatMap(([p, rs]) => rs.map((r) => daysFrom(ranges[p].from, r.date)));
  const offset = median(offsets);
  if (offsets.some((o) => Math.abs(o - offset) > DAY_SLACK)) return null;
  return { amount, offset };
}

const dayOfMonth = (rows: readonly CheckRow[]) => median(rows.map((r) => Number(r.date.slice(8))));

/**
 * Variable costs that recur: in at least 3 of the periods (the last one is the period being checked), steady in amount and day.
 * Only runs that still have a row not filed as fixed are listed; `ignore` holds keys the user said are variable.
 */
export function recurringVariable(rows: readonly CheckRow[], ranges: readonly MoneyRange[], ignore: ReadonlySet<string> = new Set()): Recurring[] {
  const out: Recurring[] = [];
  for (const run of runs(rows, ranges)) {
    const loose = run.rows.filter((r) => !isFixed(r));
    const last2 = run.byPeriod.has(ranges.length - 1) || run.byPeriod.has(ranges.length - 2); // still going, not a bill that stopped
    if (!loose.length || !last2 || ignore.has(run.key) || run.byPeriod.size < 3 || !steady(run, ranges)) continue;
    const last = latest(run.rows), lastLoose = latest(loose);
    out.push({ key: run.key, memo: last.memo, category: categoryOf(lastLoose.category), amount: last.amount, day: dayOfMonth(run.rows), periods: run.byPeriod.size, ids: loose.map((r) => r.id).sort((a, b) => a - b) });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/**
 * Fixed costs that came in at least 2 of the earlier periods (the one before included) but not in the last one, once the day they usually come has passed
 * (`today` stops a bill from being called missing before its day). `skip` holds keys the user said do not come this period.
 */
export function missingFixed(rows: readonly CheckRow[], ranges: readonly MoneyRange[], today: string, skip: ReadonlySet<string> = new Set()): Missing[] {
  const cur = ranges.length - 1, here = ranges[cur];
  if (cur < 1) return [];
  const out: Missing[] = [];
  for (const run of runs(rows, ranges)) {
    if (run.byPeriod.has(cur) || skip.has(run.key) || !run.rows.every(isFixed)) continue;
    if (run.byPeriod.size < 2 || !run.byPeriod.has(cur - 1)) continue; // came before, and still came last period
    const s = steady(run, ranges);
    if (!s) continue;
    const date = addDays(here.from, s.offset);
    if (date >= here.to || date > today) continue;
    const last = latest(run.rows);
    out.push({ key: run.key, memo: last.memo, amount: last.amount, day: Number(date.slice(8)), date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** This period's fixed costs by memo (rows without a memo share one line, key ""), biggest first, with last period's amount. */
export function fixedLines(rows: readonly CheckRow[], range: MoneyRange, prev: MoneyRange | null): FixedLine[] {
  const group = (r: MoneyRange) => {
    const m = new Map<string, { memo: string; amount: number; last: CheckRow }>();
    for (const row of rows) {
      if (!isFixed(row) || row.date < r.from || row.date >= r.to) continue;
      const key = memoKey(row.memo), g = m.get(key);
      if (!g) { m.set(key, { memo: row.memo, amount: row.amount, last: row }); continue; }
      g.amount += row.amount;
      if (latest([g.last, row]) === row) { g.last = row; g.memo = row.memo; }
    }
    return m;
  };
  const now = group(range), before = prev ? group(prev) : new Map<string, { amount: number }>();
  return [...now.entries()]
    .map(([key, g]) => ({ key, memo: g.memo, amount: g.amount, prev: prev ? before.get(key)?.amount ?? null : null }))
    .sort((a, b) => b.amount - a.amount);
}
