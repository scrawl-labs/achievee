import { describe, expect, it } from "vitest";
import { mergeEvents } from "@/lib/calendarSources";
import {
  allDayMove, daysOf, MAX_SPAN_DAYS, mergeNativeIntoMonth, nativeIdOf, parseNativeCreate, parseNativeId, parseNativeKindByTitle, parseNativePatch, toDayEvent, toDayEvents, type NativeEventRow,
} from "@/lib/nativeEvents";
import type { DayData, DayEvent } from "@/lib/types";

const create = { date: "2026-10-14", startMin: 600, endMin: 660, title: "Planning", kind: "plan" as const };
const parsed = { ...create, endDate: "2026-10-14", allDay: false };
const day = (date: string, over: Partial<DayData> = {}): DayData => ({ date, done: 0, total: 0, events: 0, tasks: [], eventList: [], ...over });

describe("parseNativeCreate", () => {
  it("accepts a valid event and trims the title", () => {
    expect(parseNativeCreate({ ...create, title: "  Planning  " })).toEqual({ ok: true, value: parsed });
  });
  it("makes an appointment when no kind is sent (what clients did before kinds existed), and rejects an unknown kind", () => {
    const { kind: _k, ...noKind } = create;
    expect(parseNativeCreate(noKind)).toEqual({ ok: true, value: { ...parsed, kind: "appointment" } });
    expect(parseNativeCreate({ ...create, kind: "meeting" }).ok).toBe(false);
  });
  it.each([
    ["not an object", null], ["missing title", { ...create, title: undefined }], ["blank title", { ...create, title: "   " }],
    ["title too long", { ...create, title: "x".repeat(201) }], ["bad date", { ...create, date: "2026-13-01" }],
    ["end before start", { ...create, startMin: 700, endMin: 600 }], ["too short", { ...create, startMin: 600, endMin: 610 }],
    ["past midnight", { ...create, startMin: 1400, endMin: 1500 }], ["fractional minute", { ...create, startMin: 600.5 }],
    ["string minute", { ...create, startMin: "600" }], ["negative", { ...create, startMin: -15 }],
  ])("rejects %s", (_name, body) => { expect(parseNativeCreate(body).ok).toBe(false); });
  it("allows an event that ends exactly at midnight", () => {
    expect(parseNativeCreate({ ...create, startMin: 1380, endMin: 1440 }).ok).toBe(true);
  });
  it("takes an all-day event over several days, covering whole days whatever times were sent", () => {
    expect(parseNativeCreate({ ...create, allDay: true, endDate: "2026-10-17", startMin: 600, endMin: 660 }))
      .toEqual({ ok: true, value: { ...parsed, allDay: true, endDate: "2026-10-17", startMin: 0, endMin: 1440 } });
    expect(parseNativeCreate({ ...create, allDay: true, startMin: 0, endMin: 1440 })).toMatchObject({ ok: true, value: { endDate: "2026-10-14", allDay: true } });
  });
  it.each([
    ["a timed event over several days", { ...create, endDate: "2026-10-15" }],
    ["a last day before the first", { ...create, allDay: true, endDate: "2026-10-13" }],
    ["a bad last day", { ...create, allDay: true, endDate: "2026-10-32" }],
    ["more days than allowed", { ...create, allDay: true, endDate: "2027-01-14" }],
    ["a non-boolean allDay", { ...create, allDay: "yes" }],
  ])("rejects %s", (_name, body) => { expect(parseNativeCreate(body).ok).toBe(false); });
  it("allows exactly the longest span", () => {
    const d = new Date(Date.parse("2026-10-14T00:00:00Z") + (MAX_SPAN_DAYS - 1) * 864e5).toISOString().slice(0, 10);
    expect(parseNativeCreate({ ...create, allDay: true, endDate: d }).ok).toBe(true);
  });
});

describe("parseNativePatch outcome", () => {
  it("takes how a plan block went", () => {
    expect(parseNativePatch({ id: 3, outcome: "done" })).toEqual({ ok: true, value: { id: 3, outcome: "done", extraMin: 0 } });
    expect(parseNativePatch({ id: 3, outcome: "over", extraMin: 30 })).toEqual({ ok: true, value: { id: 3, outcome: "over", extraMin: 30 } });
    expect(parseNativePatch({ id: 3, outcome: "" })).toEqual({ ok: true, value: { id: 3, outcome: "", extraMin: 0 } });
    expect(parseNativePatch({ id: 3, outcome: "skipped" })).toEqual({ ok: true, value: { id: 3, outcome: "skipped", extraMin: 0 } });
  });
  it("rejects anything else", () => {
    for (const b of [{ outcome: "late" }, { outcome: "done", extraMin: 30 }, { outcome: "over", extraMin: -5 }, { outcome: "over", extraMin: 9999 }, { extraMin: 30 }])
      expect(parseNativePatch({ id: 3, ...b }).ok).toBe(false);
  });
  it("toDayEvents carries it", () => {
    const r: NativeEventRow = { id: 1, date: "2026-10-14", endDate: "2026-10-14", allDay: false, startMin: 600, endMin: 660, title: "x", kind: "plan", outcome: "over", extraMin: 15 };
    expect(toDayEvents(r)[0]).toMatchObject({ outcome: "over", extraMin: 15 });
  });
});

describe("parseNativePatch", () => {
  it("changes the kind alone, and rejects an unknown kind", () => {
    expect(parseNativePatch({ id: 3, kind: "appointment" })).toEqual({ ok: true, value: { id: 3, kind: "appointment" } });
    expect(parseNativePatch({ id: 3, kind: "x" }).ok).toBe(false);
  });
  it("accepts a title-only, a date-only and a time change", () => {
    expect(parseNativePatch({ id: 3, title: "New" })).toEqual({ ok: true, value: { id: 3, title: "New" } });
    expect(parseNativePatch({ id: 3, date: "2026-10-15" })).toEqual({ ok: true, value: { id: 3, date: "2026-10-15" } });
    expect(parseNativePatch({ id: 3, startMin: 540, endMin: 600 })).toEqual({ ok: true, value: { id: 3, startMin: 540, endMin: 600 } });
  });
  it("switches to all-day over several days with the first day, and back to timed with times", () => {
    expect(parseNativePatch({ id: 3, ...allDayMove({ allDay: true, from: "2026-12-20", to: "2026-12-23" }) }))
      .toEqual({ ok: true, value: { id: 3, date: "2026-12-20", endDate: "2026-12-23", allDay: true, startMin: 0, endMin: 1440 } });
    expect(parseNativePatch({ id: 3, date: "2026-12-20", startMin: 540, endMin: 600, allDay: false }))
      .toEqual({ ok: true, value: { id: 3, date: "2026-12-20", startMin: 540, endMin: 600, allDay: false } });
  });
  it("rejects a last day without a first one, a timed several-day event, and leaving all-day without times", () => {
    expect(parseNativePatch({ id: 3, endDate: "2026-12-23" }).ok).toBe(false);
    expect(parseNativePatch({ id: 3, date: "2026-12-20", endDate: "2026-12-23", startMin: 540, endMin: 600 }).ok).toBe(false);
    expect(parseNativePatch({ id: 3, allDay: false }).ok).toBe(false);
  });
  it("rejects a time change that carries only one end, nothing to update, and a bad id", () => {
    expect(parseNativePatch({ id: 3, startMin: 540 }).ok).toBe(false);
    expect(parseNativePatch({ id: 3, endMin: 600 }).ok).toBe(false);
    expect(parseNativePatch({ id: 3 }).ok).toBe(false);
    expect(parseNativePatch({ title: "x" }).ok).toBe(false);
    expect(parseNativePatch({ id: 0, title: "x" }).ok).toBe(false);
    expect(parseNativePatch({ id: 3, title: "" }).ok).toBe(false);
  });
});

describe("parseNativeId", () => {
  it("takes digits only", () => {
    expect(parseNativeId("12")).toEqual({ ok: true, value: 12 });
    for (const bad of [null, "", "0", "-1", "1.5", "abc", "99999999999"]) expect(parseNativeId(bad).ok).toBe(false);
  });
});

describe("toDayEvent / nativeIdOf", () => {
  const row: NativeEventRow = { id: 12, date: "2026-10-14", endDate: "2026-10-14", allDay: false, startMin: 600, endMin: 660, title: "Planning", kind: "plan" };
  const trip: NativeEventRow = { id: 7, date: "2026-12-20", endDate: "2026-12-23", allDay: true, startMin: 0, endMin: 1440, title: "Jeju", kind: "appointment" };
  it("draws like any other event, marked native, with an id that cannot clash with Google ids", () => {
    expect(toDayEvent(row)).toMatchObject({ id: "n12", source: "native", allDay: false, startMin: 600, endMin: 660, title: "Planning", calendar: "Achievee", kind: "plan" });
    expect(toDayEvent(row).link).toBeUndefined();
    expect(toDayEvent(row).spanFrom).toBeUndefined();
  });
  it("puts a several-day event on each of its days inside the range, each knowing the whole span", () => {
    const all = toDayEvents(trip);
    expect(all.map((e) => [e.id, e.date])).toEqual([["n7:2026-12-20", "2026-12-20"], ["n7:2026-12-21", "2026-12-21"], ["n7:2026-12-22", "2026-12-22"], ["n7:2026-12-23", "2026-12-23"]]);
    expect(all.every((e) => e.allDay && e.spanFrom === "2026-12-20" && e.spanTo === "2026-12-23")).toBe(true);
    expect(toDayEvents(trip, "2026-12-21", "2026-12-23").map((e) => e.date)).toEqual(["2026-12-21", "2026-12-22"]);
    expect(daysOf(trip, "2026-12-24")).toEqual([]);
    expect(nativeIdOf(all[2])).toBe(7);
  });
  it("gives back the numeric id for own events only", () => {
    expect(nativeIdOf(toDayEvent(row))).toBe(12);
    expect(nativeIdOf({ id: "n12", source: "google" })).toBeNull();
    expect(nativeIdOf({ id: "abc123", source: undefined })).toBeNull();
  });
  it("mixes with Google events in time order without merging either away", () => {
    const g: DayEvent = { id: "g1", date: "2026-10-14", title: "Standup", calendar: "Work", color: "#fff", allDay: false, startMin: 540, endMin: 570 };
    expect(mergeEvents([g], [toDayEvent(row)]).map((e) => e.id)).toEqual(["g1", "n12"]);
  });
});

describe("mergeNativeIntoMonth", () => {
  const rows: NativeEventRow[] = [
    { id: 1, date: "2026-10-05", endDate: "2026-10-05", allDay: false, startMin: 600, endMin: 660, title: "own a", kind: "appointment" },
    { id: 2, date: "2026-10-05", endDate: "2026-10-05", allDay: false, startMin: 480, endMin: 510, title: "own b", kind: "appointment" },
    { id: 3, date: "2026-11-01", endDate: "2026-11-01", allDay: false, startMin: 600, endMin: 660, title: "outside the month", kind: "appointment" },
  ];
  it("adds to the count and list in time order, ignores other months, never touches the input", () => {
    const days = { "2026-10-05": day("2026-10-05", { events: 1, eventList: [{ title: "g", time: "09:00" }] }), "2026-10-06": day("2026-10-06") };
    const before = JSON.stringify(days);
    const out = mergeNativeIntoMonth(days, rows);
    expect(out["2026-10-05"].events).toBe(3);
    expect(out["2026-10-05"].eventList.map((e) => e.title)).toEqual(["own b", "g", "own a"]);
    expect(out["2026-10-06"]).toEqual(days["2026-10-06"]);
    expect(Object.keys(out)).toEqual(["2026-10-05", "2026-10-06"]);
    expect(JSON.stringify(days)).toBe(before);
  });
  it("keeps all-day Google entries (no time) first", () => {
    const days = { "2026-10-05": day("2026-10-05", { events: 1, eventList: [{ title: "trip", time: null }] }) };
    expect(mergeNativeIntoMonth(days, rows)["2026-10-05"].eventList[0].title).toBe("trip");
  });
  it("counts a several-day event on every one of its days in the month, with no time", () => {
    const days = { "2026-09-30": day("2026-09-30"), "2026-10-01": day("2026-10-01"), "2026-10-02": day("2026-10-02") };
    const trip: NativeEventRow = { id: 9, date: "2026-09-29", endDate: "2026-10-01", allDay: true, startMin: 0, endMin: 1440, title: "trip", kind: "appointment" };
    const out = mergeNativeIntoMonth(days, [trip]);
    expect([out["2026-09-30"].events, out["2026-10-01"].events, out["2026-10-02"].events]).toEqual([1, 1, 0]);
    expect(out["2026-10-01"].eventList).toEqual([{ title: "trip", time: null }]);
  });
});

describe("parseNativeKindByTitle", () => {
  it("takes a trimmed title and a kind, and rejects anything else", () => {
    expect(parseNativeKindByTitle({ title: "  운동 ", kind: "plan" })).toEqual({ ok: true, value: { title: "운동", kind: "plan" } });
    expect(parseNativeKindByTitle({ title: "운동", kind: "x" }).ok).toBe(false);
    expect(parseNativeKindByTitle({ title: "   ", kind: "plan" }).ok).toBe(false);
    expect(parseNativeKindByTitle(null).ok).toBe(false);
  });
});
