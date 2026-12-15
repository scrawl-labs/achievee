import { describe, expect, it } from "vitest";
import { dayOfSpan, layoutRow, type DayLine } from "@/lib/spanLanes";
import { selectUpcoming } from "@/lib/upcoming";
import type { DayEvent } from "@/lib/types";

const ev = (id: string, date: string, over: Partial<DayEvent> = {}): DayEvent => ({ id, date, title: id, calendar: "c", color: "#000", allDay: true, startMin: 0, endMin: 1440, ...over });
/** A several-day event as /api/events sends it: one entry per day. */
const span = (id: string, from: string, to: string, over: Partial<DayEvent> = {}) => {
  const out: DayEvent[] = [];
  for (let d = from; d <= to; d = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)) out.push(ev(`${id}:${d}`, d, { spanFrom: from, spanTo: to, ...over }));
  return out;
};
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const byDay = (events: DayEvent[]) => Object.fromEntries(WEEK.map((d) => [d, events.filter((e) => e.date === d)]));
const show = (l: DayLine) => (l.kind === "gap" ? "-" : l.kind === "one" ? l.e.title : `${l.piece.e.title.replace(/:.*/, "")}${l.piece.head ? "<" : ""}${l.piece.tail ? ">" : ""}`);

describe("layoutRow", () => {
  it("keeps a several-day event on one line across the row, with one-day events filling the free slots", () => {
    const rows = layoutRow(WEEK, byDay([...span("trip", "2026-12-16", "2026-12-18"), ...span("exam", "2026-12-14", "2026-12-15"), ev("dentist", "2026-12-17", { allDay: false })]));
    expect(rows.map((r) => r.map(show).join(" "))).toEqual(["exam<", "exam>", "trip<", "trip dentist", "trip>", "", ""]);
  });
  it("stacks overlapping bars on separate lines and leaves a gap where a lower bar continues", () => {
    const rows = layoutRow(WEEK, byDay([...span("a", "2026-12-14", "2026-12-17"), ...span("b", "2026-12-16", "2026-12-19")]));
    expect(rows.map((r) => r.map(show).join(" "))).toEqual(["a<", "a", "a b<", "a> b", "- b", "- b>", ""]);
  });
  it("starts a bar that began before the row at the row's first day, marked as continuing, and says how far it runs", () => {
    const rows = layoutRow(WEEK, byDay(span("trip", "2026-12-10", "2026-12-15")));
    const first = rows[0][0];
    expect(first.kind === "span" && first.piece).toMatchObject({ head: true, cont: true, tail: false, len: 2 });
  });
});

describe("dayOfSpan", () => {
  it("counts the day within the span, and is null for a one-day event", () => {
    expect(dayOfSpan({ spanFrom: "2026-12-20", spanTo: "2026-12-23" }, "2026-12-21")).toEqual({ i: 2, n: 4 });
    expect(dayOfSpan({}, "2026-12-21")).toBeNull();
  });
});

describe("selectUpcoming with several-day events", () => {
  it("lists an own trip once, from its first day in range", () => {
    const trip = span("n7", "2026-12-14", "2026-12-17", { source: "native", kind: "appointment" });
    const up = selectUpcoming(trip, "2026-12-15", 600);
    expect(up.rows.map((e) => e.date)).toEqual(["2026-12-15"]);
  });
});
