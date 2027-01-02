import { addDays, isYmd } from "./dates";
import { fail, isGoalId, isRecord, parseText, type Parsed } from "./goals";
import type { DayData, DayEvent } from "./types";

/** Own calendar events: created in Achievee, stored here, shown mixed with the Google ones. Pure helpers, no React, no I/O. */
/** appointment: something booked (shown in Upcoming). plan: a block you set aside for yourself (shown only in the calendar). */
export type EventKind = "appointment" | "plan";
export const isEventKind = (v: unknown): v is EventKind => v === "appointment" || v === "plan";
/** How a plan block went, told after its time: done, done but it took `extraMin` longer, or not done. */
/** How a plan block went. "skipped": not done, and let go for this week rather than moved to another time. */
export type Outcome = "done" | "over" | "missed" | "skipped";
export const isOutcome = (v: unknown): v is Outcome => v === "done" || v === "over" || v === "missed" || v === "skipped";
/** The longest "it took longer" that can be told (minutes). */
export const EXTRA_MAX = 8 * 60;
/** `endDate` is the last day (inclusive), the same as `date` for a one-day event. Only all-day events span several days. */
/** `routine`: the routine that put it in (absent for one made by hand). */
export type NativeEventRow = { id: number; date: string; endDate: string; allDay: boolean; startMin: number; endMin: number; title: string; kind: EventKind; outcome?: Outcome; extraMin?: number; routine?: number };
export type NativeEventCreate = { date: string; endDate?: string; allDay?: boolean; startMin: number; endMin: number; title: string; kind: EventKind; routine?: number };
/** `outcome` "" clears it. Moving an event to another day or time clears it too (the db layer does that). */
export type NativeEventPatch = { id: number; title?: string; date?: string; endDate?: string; allDay?: boolean; startMin?: number; endMin?: number; kind?: EventKind; outcome?: Outcome | ""; extraMin?: number };

export const NATIVE_CALENDAR = "Achievee";
export const NATIVE_COLOR = "#7c8cff";
/** Abuse guard only: more own events than this on one (user, date) is rejected with 400. */
export const NATIVE_EVENT_HARD_LIMIT = 100;
export const MIN_EVENT_MINUTES = 15;
/** The longest all-day event, first and last day included. */
export const MAX_SPAN_DAYS = 92;
const DAY_MIN = 1440;

/** Days from `from` to `to`, both included (1 for the same day). */
export const spanDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;
/** All-day events: a last day not before the first and at most MAX_SPAN_DAYS days in all. Timed events stay on one day. */
function parseDays(date: string, allDay: boolean, end: unknown): Parsed<string> {
  if (end === undefined) return { ok: true, value: date };
  if (!isYmd(end)) return fail("bad end date");
  if (end === date) return { ok: true, value: date };
  if (!allDay || end < date || spanDays(date, end) > MAX_SPAN_DAYS) return fail("bad end date");
  return { ok: true, value: end };
}

const isMinute = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
/** A start before the end, at least MIN_EVENT_MINUTES long, inside one day. */
const validSpan = (start: unknown, end: unknown): start is number =>
  isMinute(start, DAY_MIN - MIN_EVENT_MINUTES) && isMinute(end, DAY_MIN) && (end as number) - start >= MIN_EVENT_MINUTES;

export function parseNativeCreate(b: unknown): Parsed<NativeEventCreate> {
  if (!isRecord(b)) return fail("bad input");
  if (!isYmd(b.date)) return fail("bad date");
  if (!validSpan(b.startMin, b.endMin)) return fail("bad time");
  if (b.kind !== undefined && !isEventKind(b.kind)) return fail("bad kind");
  if (b.allDay !== undefined && typeof b.allDay !== "boolean") return fail("bad allDay");
  const allDay = b.allDay === true;
  const endDate = parseDays(b.date, allDay, b.endDate);
  if (!endDate.ok) return endDate;
  const kind: EventKind = isEventKind(b.kind) ? b.kind : "appointment"; // a client that sends no kind made appointments before
  const title = parseText(b.title);
  if (!title.ok) return title;
  // an all-day event covers the whole day whatever times were sent
  const [startMin, endMin] = allDay ? [0, DAY_MIN] : [b.startMin, b.endMin as number];
  return { ok: true, value: { date: b.date, endDate: endDate.value, allDay, startMin, endMin, title: title.value, kind } };
}

export function parseNativePatch(b: unknown): Parsed<NativeEventPatch> {
  if (!isRecord(b) || !isGoalId(b.id)) return fail("bad input");
  let value: NativeEventPatch = { id: b.id };
  if (b.title !== undefined) {
    const t = parseText(b.title);
    if (!t.ok) return t;
    value = { ...value, title: t.value };
  }
  if (b.date !== undefined) {
    if (!isYmd(b.date)) return fail("bad date");
    value = { ...value, date: b.date };
  }
  if (b.kind !== undefined) {
    if (!isEventKind(b.kind)) return fail("bad kind");
    value = { ...value, kind: b.kind };
  }
  if (b.startMin !== undefined || b.endMin !== undefined) { // a time change always carries both ends
    if (!validSpan(b.startMin, b.endMin)) return fail("bad time");
    value = { ...value, startMin: b.startMin as number, endMin: b.endMin as number };
  }
  if (b.allDay !== undefined) {
    if (typeof b.allDay !== "boolean") return fail("bad allDay");
    // switching to all-day covers the whole day; switching back needs the times it gets
    if (b.allDay) value = { ...value, allDay: true, startMin: 0, endMin: DAY_MIN };
    else if (b.startMin === undefined) return fail("bad time");
    else value = { ...value, allDay: false };
  }
  if (b.endDate !== undefined) { // the last day is only ever set together with the first one
    if (b.date === undefined) return fail("bad end date");
    const end = parseDays(b.date as string, b.allDay === true, b.endDate);
    if (!end.ok) return end;
    value = { ...value, endDate: end.value };
  }
  if (b.outcome !== undefined) {
    if (b.outcome !== "" && !isOutcome(b.outcome)) return fail("bad outcome");
    value = { ...value, outcome: b.outcome, extraMin: 0 };
  }
  if (b.extraMin !== undefined) { // only says something with "over"
    if (b.outcome !== "over" || !isMinute(b.extraMin, EXTRA_MAX)) return fail("bad extraMin");
    value = { ...value, extraMin: b.extraMin };
  }
  return Object.keys(value).length > 1 ? { ok: true, value } : fail("nothing to update");
}

/** Bulk kind change: every own event whose title is exactly this one (titles are encrypted, so the match is done after decrypting). */
export type NativeKindByTitle = { title: string; kind: EventKind };
export function parseNativeKindByTitle(b: unknown): Parsed<NativeKindByTitle> {
  if (!isRecord(b)) return fail("bad input");
  const t = parseText(b.title);
  if (!t.ok) return t;
  if (!isEventKind(b.kind)) return fail("bad kind");
  return { ok: true, value: { title: t.value, kind: b.kind } };
}

export function parseNativeId(raw: string | null): Parsed<number> {
  const id = raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
  return isGoalId(id) ? { ok: true, value: id } : fail("bad id");
}

/** What the composer chose: the first and last day (the same for one day), and whether it is all-day. */
export type EventDays = { allDay: boolean; from: string; to: string };
/** Where an own event goes when it is dragged or edited; `endDate` and `allDay` only when the composer changed them. */
export type NativeMove = { date: string; startMin: number; endMin: number; endDate?: string; allDay?: boolean };
/** The composer's "all day" choice as an event change: the whole of each day from the first to the last. */
export const allDayMove = (d: EventDays): NativeMove => ({ date: d.from, endDate: d.to, allDay: true, startMin: 0, endMin: DAY_MIN });

/** Every day an own event covers, inside [from, to) when given (`to` exclusive, like /api/events). */
export function daysOf(r: Pick<NativeEventRow, "date" | "endDate">, from?: string, to?: string): string[] {
  const out: string[] = [], last = r.endDate > r.date ? r.endDate : r.date; // a missing last day is the first one
  for (let d = from && from > r.date ? from : r.date; d <= last && (!to || d < to) && out.length < MAX_SPAN_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * The shape every calendar view already draws: one entry per day, like the Google events. The id keeps own events apart from
 * Google ids ("n12"); a several-day event gets the day on it ("n12:2026-12-21") and its first and last day in spanFrom / spanTo.
 */
export function toDayEvents(r: NativeEventRow, from?: string, to?: string): DayEvent[] {
  const multi = !!r.endDate && r.endDate > r.date;
  return daysOf(r, from, to).map((d) => ({
    id: multi ? `n${r.id}:${d}` : `n${r.id}`, date: d, title: r.title, calendar: NATIVE_CALENDAR, color: NATIVE_COLOR,
    allDay: r.allDay === true, startMin: r.startMin, endMin: r.endMin, source: "native", kind: r.kind,
    ...(multi ? { spanFrom: r.date, spanTo: r.endDate } : {}),
    ...(r.outcome ? { outcome: r.outcome, ...(r.outcome === "over" ? { extraMin: r.extraMin ?? 0 } : {}) } : {}),
    ...(r.routine ? { routine: true } : {}),
  }));
}
/** One-day events only (the single entry); kept for callers that have one row of one day. */
export const toDayEvent = (r: NativeEventRow): DayEvent => toDayEvents(r)[0];

/** "n12" or "n12:2026-12-21" -> 12; anything else (a Google id) -> null. */
export const nativeIdOf = (e: Pick<DayEvent, "id" | "source">): number | null => {
  const m = e.source === "native" ? /^n(\d+)(?::\d{4}-\d{2}-\d{2})?$/.exec(e.id) : null;
  return m ? Number(m[1]) : null;
};

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Adds own events to the month's per-day event count and list. Pure: returns new day objects, ignores rows whose date
 * is not one of the given days, and keeps the list in time order (all-day entries, which have no time, first).
 */
export function mergeNativeIntoMonth(days: Readonly<Record<string, DayData>>, rows: readonly NativeEventRow[]): Record<string, DayData> {
  const add = new Map<string, NativeEventRow[]>();
  for (const r of rows) for (const d of daysOf(r)) {
    if (!Object.prototype.hasOwnProperty.call(days, d)) continue;
    add.set(d, [...(add.get(d) ?? []), r]);
  }
  return Object.fromEntries(Object.entries(days).map(([date, d]) => {
    const extra = add.get(date);
    if (!extra) return [date, { ...d }];
    const eventList = [...d.eventList, ...extra.map((r) => ({ title: r.title, time: r.allDay ? null : hhmm(r.startMin) }))]
      .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
    return [date, { ...d, events: d.events + extra.length, eventList }];
  }));
}
