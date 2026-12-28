/** Planning a week: free time, planned time, and how long a dragged goal should land for. Pure. */
import { addDays } from "./dates";

/** The part of the day "free time" counts: 9:00 to 22:00. */
export const PLAN_FROM = 9 * 60;
export const PLAN_TO = 22 * 60;
/** Estimates offered for a goal (minutes in all, over the week). */
export const ESTIMATES = [30, 60, 90, 120, 180, 240, 360, 480, 600] as const;
/** One block of a goal is at most this long: a long goal goes in as several sittings. */
export const CHUNK_MAX = 120;
/** What a dropped to-do (or a goal with no estimate) lasts. */
export const DEFAULT_BLOCK = 60;

type Timed = { allDay: boolean; startMin: number; endMin: number };
type Ev = Timed & { title: string; source?: "google" | "native"; kind?: "appointment" | "plan" };

/** Minutes between `from` and `to` that no timed event covers (overlaps counted once). */
export function freeMinutes(events: readonly Timed[], from = PLAN_FROM, to = PLAN_TO): number {
  const busy = events.filter((e) => !e.allDay).map((e) => [Math.max(e.startMin, from), Math.min(e.endMin, to)] as const)
    .filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  let at = from, free = 0;
  for (const [s, e] of busy) {
    if (s > at) free += s - at;
    at = Math.max(at, e);
  }
  return free + Math.max(0, to - at);
}

/** An own plan block (not an appointment, not a Google event). */
export const isPlan = (e: Ev) => e.source === "native" && e.kind === "plan" && !e.allDay;

/** Same title, ignoring case and the spaces around it. */
export const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Minutes of plan blocks, all of them or only those titled `title` (a goal dragged in keeps its text as the title). */
export function plannedMinutes(events: readonly Ev[], title?: string): number {
  return events.filter((e) => isPlan(e) && (title === undefined || sameTitle(e.title, title))).reduce((n, e) => n + e.endMin - e.startMin, 0);
}

/** How long the next block of a goal lasts: what is still unplanned, at most CHUNK_MAX; a goal with no estimate (or already covered) gets the default. */
export function nextBlock(estimate: number, planned: number): number {
  const left = estimate - planned;
  if (estimate <= 0 || left <= 0) return DEFAULT_BLOCK;
  return Math.max(30, Math.min(CHUNK_MAX, Math.ceil(left / 15) * 15));
}

/** Hours and minutes, for "{h}시간 {m}분"-style labels. */
export const hm = (minutes: number) => ({ h: Math.floor(minutes / 60), m: minutes % 60 });

/**
 * The first gap of `len` minutes from `fromMin` on `fromDate` (rounded up to the quarter hour), else on the next days,
 * inside PLAN_FROM..PLAN_TO, that no timed event covers. Looks `days` days ahead in all; null when nothing fits.
 */
export function nextFreeSlot(events: readonly (Timed & { date: string })[], len: number, fromDate: string, fromMin: number, days = 7): { date: string; startMin: number; endMin: number } | null {
  for (let i = 0; i < days; i++) {
    const d = addDays(fromDate, i);
    let at = i === 0 ? Math.max(PLAN_FROM, Math.ceil(fromMin / 15) * 15) : PLAN_FROM;
    const busy = events.filter((e) => e.date === d && !e.allDay).map((e) => [e.startMin, e.endMin] as const).sort((a, b) => a[0] - b[0]);
    for (const [s, e] of busy) {
      if (e <= at) continue;
      if (s - at >= len) break;
      at = Math.max(at, e);
    }
    if (at + len <= PLAN_TO) return { date: d, startMin: at, endMin: at + len };
  }
  return null;
}

/**
 * A few free times to offer for one thing (`n`, earliest first), each on a different day while there are days left,
 * between `fromDate` at `fromMin` and `lastDate`. Later picks then fill the same days around the earlier ones.
 */
export function slotChoices(events: readonly (Timed & { date: string })[], len: number, fromDate: string, fromMin: number, lastDate: string, n = 3) {
  const span = (from: string) => Math.max(0, Math.round((Date.parse(lastDate) - Date.parse(from)) / 864e5) + 1);
  const out: { date: string; startMin: number; endMin: number }[] = [];
  let d = fromDate, m = fromMin;
  while (out.length < n && span(d) > 0) {
    const s = nextFreeSlot(events, len, d, m, span(d));
    if (!s) break;
    out.push(s);
    d = addDays(s.date, 1); m = 0;
  }
  while (out.length < n) {
    const s = nextFreeSlot([...events, ...out.map((x) => ({ ...x, allDay: false }))], len, fromDate, fromMin, span(fromDate));
    if (!s) break;
    out.push(s);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

/** How long plan blocks really took, from the blocks told done or done late: their planned minutes and those plus the extra. */
export type Pace = { n: number; planned: number; actual: number };
/** Fewer told blocks than this and the pace says nothing yet. */
export const PACE_MIN = 3;

/**
 * The room to add when planning: actual / planned, rounded to a tenth, between 1 and 2. Null until there are PACE_MIN
 * blocks to go by; 1 when things take about as long as planned (under 1.1).
 */
export function paceFactor(p: Pace | null | undefined): number | null {
  if (!p || p.n < PACE_MIN || p.planned <= 0) return null;
  const r = p.actual / p.planned;
  return r < 1.1 ? 1 : Math.min(2, Math.round(r * 10) / 10);
}

/** `minutes` with the room added, rounded up to the quarter hour. */
export const withRoom = (minutes: number, factor: number | null) => (factor && factor > 1 ? Math.ceil((minutes * factor) / 15) * 15 : minutes);
