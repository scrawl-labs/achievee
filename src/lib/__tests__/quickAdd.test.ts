import { describe, expect, it } from "vitest";
import { hhmm, quickPrompt, saveRequest, toItem, toResult, undoRequest } from "../quickAdd";

const today = "2026-12-06"; // a Sunday
const row = (o: Record<string, unknown>) => ({ type: "todo", date: today, text: "", amount: null, category: null, need: null, kind: null, minutes: null, start: null, end: null, ...o });

describe("quickPrompt", () => {
  it("puts the day and weekday before the note", () => {
    expect(quickPrompt("점심 9000원", today)).toBe("Today: 2026-12-06 (Sun)\nNote: 점심 9000원");
  });
});

describe("hhmm", () => {
  it("reads 24-hour times", () => {
    expect(hhmm("09:30")).toBe(570);
    expect(hhmm("24:00")).toBe(1440);
  });
  it("rejects anything else", () => {
    for (const v of ["24:30", "12:60", "3pm", "", null, 900]) expect(hhmm(v)).toBeNull();
  });
});

describe("toItem", () => {
  it("keeps a valid expense and falls back to 'other' for an unknown category", () => {
    expect(toItem(row({ type: "expense", text: "점심", amount: 9000, category: "food", need: true }), today))
      .toEqual({ type: "expense", date: today, text: "점심", amount: 9000, category: "food", need: true });
    expect(toItem(row({ type: "expense", amount: 500, category: "pets", need: null }), today))
      .toMatchObject({ category: "other", need: true });
  });
  it("drops money rows without a positive whole amount", () => {
    for (const amount of [0, -5, 12.5, null, "9000"]) expect(toItem(row({ type: "expense", amount }), today)).toBeNull();
    expect(toItem(row({ type: "income", amount: null }), today)).toBeNull();
  });
  it("keeps workouts with minutes and an allowed kind", () => {
    expect(toItem(row({ type: "workout", kind: "gym", minutes: 60 }), today)).toEqual({ type: "workout", date: today, text: "", kind: "gym", minutes: 60 });
    expect(toItem(row({ type: "workout", kind: "boxing", minutes: 30 }), today)).toMatchObject({ kind: "other" });
    expect(toItem(row({ type: "workout", kind: "run", minutes: 0 }), today)).toBeNull();
  });
  it("gives an event without a usable end one hour", () => {
    expect(toItem(row({ type: "event", text: "치과", start: "15:00", end: null }), today)).toMatchObject({ startMin: 900, endMin: 960 });
    expect(toItem(row({ type: "event", text: "치과", start: "15:00", end: "15:05" }), today)).toMatchObject({ endMin: 960 });
    expect(toItem(row({ type: "event", text: "늦은 약속", start: "23:30", end: null }), today)).toMatchObject({ startMin: 1410, endMin: 1440 });
  });
  it("drops events with no time or title, and to-dos with no text", () => {
    expect(toItem(row({ type: "event", text: "치과", start: null }), today)).toBeNull();
    expect(toItem(row({ type: "event", text: "", start: "10:00" }), today)).toBeNull();
    expect(toItem(row({ type: "todo", text: "  " }), today)).toBeNull();
  });
  it("drops rows dated far from today or not dated at all", () => {
    expect(toItem(row({ text: "x", date: "2020-01-01" }), today)).toBeNull();
    expect(toItem(row({ text: "x", date: "2026-02-30" }), today)).toBeNull();
    expect(toItem(row({ text: "x", date: "내일" }), today)).toBeNull();
  });
});

describe("toResult", () => {
  it("keeps the good rows, drops the bad ones and caps the count", () => {
    const items = [row({ text: "a" }), row({ type: "nope" }), ...Array.from({ length: 12 }, (_, i) => row({ text: `t${i}` }))];
    const r = toResult({ items, note: " 확인해 주세요 " }, today);
    expect(r.items).toHaveLength(10);
    expect(r.items[0]).toMatchObject({ text: "a" });
    expect(r.note).toBe("확인해 주세요");
  });
  it("treats anything malformed as nothing understood", () => {
    expect(toResult(null, today)).toEqual({ items: [], note: "" });
    expect(toResult({ items: "x" }, today)).toEqual({ items: [], note: "" });
  });
});

describe("saveRequest", () => {
  it("uses the same endpoints and bodies as the regular forms", () => {
    expect(saveRequest({ type: "expense", date: today, text: "커피", amount: 4500, category: "cafe", need: false }))
      .toEqual({ url: "/api/expenses", body: { date: today, category: "cafe", memo: "커피", amount: 4500, need: false } });
    expect(saveRequest({ type: "event", date: today, text: "치과", startMin: 900, endMin: 960 }))
      .toEqual({ url: "/api/native-events", body: { date: today, startMin: 900, endMin: 960, title: "치과", kind: "appointment" } });
    expect(saveRequest({ type: "workout", date: today, text: "", kind: "run", minutes: 30 }).url).toBe("/api/workouts");
    expect(saveRequest({ type: "income", date: today, text: "월급", amount: 3000000 }).url).toBe("/api/income");
    expect(saveRequest({ type: "todo", date: today, text: "장보기" })).toEqual({ url: "/api/todos", body: { date: today, text: "장보기" } });
  });
});

describe("intake", () => {
  it("keeps water in ml and protein in grams within the day limits", () => {
    expect(toItem(row({ type: "intake", kind: "water", amount: 2000 }), today)).toEqual({ type: "intake", date: today, kind: "water", amount: 2000 });
    expect(toItem(row({ type: "intake", kind: "protein", amount: 72 }), today)).toEqual({ type: "intake", date: today, kind: "protein", amount: 72 });
    expect(toItem(row({ type: "intake", kind: "protein", amount: 5000 }), today)).toBeNull();
    expect(toItem(row({ type: "intake", kind: "coffee", amount: 1 }), today)).toBeNull();
  });
  it("adds to the day total, and undoes by taking the same amount off", () => {
    const it = { type: "intake", date: today, kind: "water", amount: 500 } as const;
    expect(saveRequest(it)).toEqual({ url: "/api/intake", body: { date: today, kind: "water", delta: 500 } });
    expect(undoRequest(it, null)).toEqual({ url: "/api/intake", method: "POST", body: { date: today, kind: "water", delta: -500 } });
  });
});

describe("undoRequest", () => {
  it("deletes records by the id their save returned", () => {
    expect(undoRequest({ type: "expense", date: today, text: "", amount: 1, category: "other", need: true }, 41)).toEqual({ url: "/api/expenses?id=41", method: "DELETE" });
    expect(undoRequest({ type: "todo", date: today, text: "x" }, 7)).toEqual({ url: "/api/todos?id=7", method: "DELETE" });
  });
  it("has nothing to undo without an id", () => {
    expect(undoRequest({ type: "todo", date: today, text: "x" }, null)).toBeNull();
  });
});
