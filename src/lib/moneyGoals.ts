/**
 * Saving goals in three stretches that hand on to each other: short (within a year, kept in savings),
 * mid (one to five years, savings and investments mixed), long (past five years, mostly investments). Pure.
 */
export const GOAL_TIERS = ["short", "mid", "long"] as const;
export type GoalTier = (typeof GOAL_TIERS)[number];
export const isGoalTier = (v: unknown): v is GoalTier => (GOAL_TIERS as readonly unknown[]).includes(v);

/** target 0 = no amount (retirement: just keep going); due "" = no date, else YYYY-MM. */
export type GoalInput = { name: string; tier: GoalTier; target: number; due: string; baseSaving: number; baseInvest: number; investValue: number | null };
export type MoneyGoalRow = GoalInput & { id: number; done: boolean };

export const MAX_GOALS = 30;
export const MAX_AMOUNT = 2_000_000_000; // the columns are 32-bit
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const amount = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_AMOUNT ? (v as number) : null);

/** A goal from a request body, or null when anything is off. */
export function parseGoal(b: Record<string, unknown>): GoalInput | null {
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 40) : "";
  const target = amount(b.target ?? 0), baseSaving = amount(b.baseSaving ?? 0), baseInvest = amount(b.baseInvest ?? 0);
  const investValue = b.investValue === null || b.investValue === undefined ? null : amount(b.investValue);
  const due = b.due === undefined || b.due === "" ? "" : typeof b.due === "string" && YM.test(b.due) ? b.due : null;
  if (!name || !isGoalTier(b.tier) || target === null || baseSaving === null || baseInvest === null || due === null) return null;
  if (b.investValue !== null && b.investValue !== undefined && investValue === null) return null;
  return { name, tier: b.tier, target, due, baseSaving, baseInvest, investValue };
}

/** Money linked to a goal: savings and investing put in (all time), in the three periods before this one, and in this one. */
export type GoalSums = { saving: number; invest: number; recent: number; current: number };
export const NO_SUMS: GoalSums = { saving: 0, invest: 0, recent: 0, current: 0 };

export type GoalTotals = {
  deposit: number;        // kept in savings: what was there at the start plus what went in
  principal: number;      // put into investments
  value: number;          // the investments today (typed in), or the principal when never typed
  total: number;          // deposit + value
  gain: number;           // value - principal
  share: number | null;   // total / target, capped at 1; null without a target
  reached: boolean;
};

export function goalTotals(g: GoalInput, s: GoalSums): GoalTotals {
  const deposit = g.baseSaving + s.saving, principal = g.baseInvest + s.invest;
  const value = g.investValue ?? principal, total = deposit + value;
  return {
    deposit, principal, value, total, gain: value - principal,
    share: g.target > 0 ? Math.min(1, total / g.target) : null,
    reached: g.target > 0 && total >= g.target,
  };
}

/** Months from `ym` to `due`, both YYYY-MM: 2026-12 → 2027-05 is 5. */
export const monthsUntil = (ym: string, due: string) =>
  (Number(due.slice(0, 4)) - Number(ym.slice(0, 4))) * 12 + Number(due.slice(5, 7)) - Number(ym.slice(5, 7));
export const addYm = (ym: string, n: number) => {
  const m = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
};

export type GoalPace =
  | { kind: "reached" }
  | { kind: "open"; monthly: number }                                    // no target: how much goes in a month lately
  | { kind: "late" }                                                     // the date has passed and it is not there yet
  | { kind: "plan"; left: number; months: number | null; need: number | null; monthly: number; eta: string | null; onTime: boolean | null };

/**
 * How the goal is going, from the last three periods' pace (`s.recent` / 3, or this period's when there is no history yet).
 * need: a month's share of what is left to reach it by the date; eta: the month it lands at the current pace.
 */
export function goalPace(g: GoalInput, t: GoalTotals, s: GoalSums, ym: string): GoalPace {
  const monthly = s.recent > 0 ? Math.round(s.recent / 3) : s.current;
  if (t.reached) return { kind: "reached" };
  if (g.target <= 0) return { kind: "open", monthly };
  const left = g.target - t.total;
  const months = g.due ? monthsUntil(ym, g.due) : null;
  if (months !== null && months < 0) return { kind: "late" };
  const need = months === null ? null : Math.ceil(left / Math.max(1, months));
  const eta = monthly > 0 ? addYm(ym, Math.ceil(left / monthly)) : null;
  return { kind: "plan", left, months, need, monthly, eta, onTime: eta === null || !g.due ? null : eta <= g.due };
}

/** Investments under what was put in, on money meant to stay a while: say there is time, not that something is wrong. */
export const calmLoss = (g: GoalInput, t: GoalTotals) => t.gain < 0 && g.tier !== "short";

/** The goal to carry a finished goal's monthly money on to: the next unfinished one in the same stretch, else in a later one. */
export function nextGoal(goals: readonly (MoneyGoalRow & { reached: boolean })[], from: MoneyGoalRow): MoneyGoalRow | null {
  const rank = (t: GoalTier) => GOAL_TIERS.indexOf(t);
  return goals
    .filter((g) => g.id !== from.id && !g.done && !g.reached && rank(g.tier) >= rank(from.tier))
    .sort((a, b) => rank(a.tier) - rank(b.tier) || (a.due || "9999").localeCompare(b.due || "9999") || a.id - b.id)[0] ?? null;
}

/** The timeline runs from this month to the end of the latest due year: at least to the end of three years out, at most fifteen years. */
export function timelineSpan(ym: string, dues: readonly string[]) {
  const y0 = Number(ym.slice(0, 4));
  const last = Math.min(y0 + 14, Math.max(y0 + 3, ...dues.filter(Boolean).map((d) => Number(d.slice(0, 4)))));
  const months = monthsUntil(ym, `${last}-12`) + 1;
  // a tick at each new year inside the span, placed at the start of January
  const ticks = Array.from({ length: last - y0 }, (_, i) => y0 + 1 + i).map((y) => ({ year: y, at: monthsUntil(ym, `${y}-01`) / months }));
  return { start: ym, months, last, ticks };
}

/** Where the end of month `m` sits on the timeline, 0..1. */
export const timelineAt = (span: { start: string; months: number }, m: string) =>
  Math.min(1, Math.max(0, (monthsUntil(span.start, m) + 1) / span.months));

/** A rough amount for sentences: three significant digits (1,308,334 → 1,310,000), rounded up when it is what is needed. */
export function roughly(n: number, up = false) {
  if (!Number.isFinite(n) || Math.abs(n) < 1000) return up ? Math.ceil(n) : Math.round(n);
  const unit = 10 ** (Math.floor(Math.log10(Math.abs(n))) - 2);
  return (up ? Math.ceil(n / unit) : Math.round(n / unit)) * unit;
}

/** Further off than this past the date, a landing month says nothing useful (and only discourages): leave it out. */
export const FAR_YEARS = 5;
export const etaTooFar = (eta: string, due: string) => Number(eta.slice(0, 4)) - Number((due || eta).slice(0, 4)) > FAR_YEARS;
