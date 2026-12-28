/** Planning a week: free time, planned time, and how long a dragged goal should land for. Pure. */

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
