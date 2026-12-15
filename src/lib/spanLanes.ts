import type { DayEvent } from "./types";

/** One day's piece of a several-day event inside a row of days (a week). */
export type SpanPiece = {
  e: DayEvent;
  /** The first day of the piece in this row: the bar's label goes here. */
  head: boolean;
  /** The event's last day: the bar ends here (otherwise it runs on into the next row). */
  tail: boolean;
  /** The head of a piece that started before this row (shown with a "continues" mark). */
  cont: boolean;
  /** Days the piece covers in this row from here (the label may run that far). */
  len: number;
};
/** One line of a day: a piece of a several-day event, a one-day event, or an empty slot that keeps the bars lined up. */
export type DayLine = { kind: "span"; piece: SpanPiece } | { kind: "one"; e: DayEvent } | { kind: "gap" };

/** The same event on every day it covers ("cal:ev:2026-12-21" and "n12:2026-12-21" -> one key). */
const spanKey = (e: DayEvent) => e.id.replace(/:\d{4}-\d{2}-\d{2}$/, "");
export const isSpan = (e: Pick<DayEvent, "spanFrom" | "spanTo">) => !!e.spanFrom && !!e.spanTo && e.spanTo > e.spanFrom;
/** "Day 2 of 4": which day of a several-day event `date` is, and how many days it has. */
export function dayOfSpan(e: Pick<DayEvent, "spanFrom" | "spanTo">, date: string): { i: number; n: number } | null {
  if (!isSpan(e)) return null;
  const at = (d: string) => Date.parse(`${d}T00:00:00Z`) / 864e5;
  return { i: at(date) - at(e.spanFrom!) + 1, n: at(e.spanTo!) - at(e.spanFrom!) + 1 };
}

/**
 * Lays out a row of consecutive days: every several-day event keeps one lane for the whole row, so its bar lines up from cell to
 * cell, and one-day events fill the free slots below and between the bars. `byDay` holds each day's events in the order to show.
 */
export function layoutRow(days: readonly string[], byDay: Readonly<Record<string, readonly DayEvent[]>>): DayLine[][] {
  type Run = { key: string; first: number; last: number; from: string; byIdx: Map<number, DayEvent> };
  const runs = new Map<string, Run>();
  days.forEach((d, i) => {
    for (const e of byDay[d] ?? []) {
      if (!isSpan(e)) continue;
      const key = spanKey(e);
      const r = runs.get(key) ?? { key, first: i, last: i, from: e.spanFrom!, byIdx: new Map() };
      r.first = Math.min(r.first, i); r.last = Math.max(r.last, i); r.byIdx.set(i, e);
      runs.set(key, r);
    }
  });
  // earlier start first, then the longer one, so long bars sit on top and stay put
  const order = [...runs.values()].sort((a, b) => a.from.localeCompare(b.from) || (b.last - b.first) - (a.last - a.first) || a.key.localeCompare(b.key));
  const lanes: Run[][] = [];
  for (const r of order) {
    const free = lanes.find((ln) => ln.every((o) => o.last < r.first || o.first > r.last));
    if (free) free.push(r); else lanes.push([r]);
  }
  return days.map((d, i) => {
    const slots: DayLine[] = lanes.map((ln) => {
      const r = ln.find((o) => o.byIdx.has(i));
      if (!r) return { kind: "gap" };
      const e = r.byIdx.get(i)!;
      let len = 1;
      while (r.byIdx.has(i + len)) len++;
      const head = i === r.first;
      return { kind: "span", piece: { e, head, tail: d === e.spanTo, cont: head && d > e.spanFrom!, len } };
    });
    const ones = (byDay[d] ?? []).filter((e) => !isSpan(e));
    // one-day events take the empty slots first, then go below the bars
    const lines = slots.map((s) => (s.kind === "gap" && ones.length ? { kind: "one" as const, e: ones.shift()! } : s));
    lines.push(...ones.map((e) => ({ kind: "one" as const, e })));
    while (lines.length && lines[lines.length - 1].kind === "gap") lines.pop();
    return lines;
  });
}
