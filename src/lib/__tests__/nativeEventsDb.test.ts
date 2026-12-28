import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls, queue } = vi.hoisted(() => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  return { calls: [] as { text: string; params: unknown[] }[], queue: { v: [] as unknown[][] } };
});
vi.mock("@neondatabase/serverless", () => ({
  neon: () => Object.assign(
    (strings: TemplateStringsArray, ...params: unknown[]) => {
      const text = strings.join("?");
      if (/^\s*(CREATE|ALTER)\b|^\s*UPDATE saving SET goal_ids = ARRAY\[goal_id\]/.test(text)) return Promise.resolve([]); // schema bootstrap is not part of what is asserted
      calls.push({ text, params });
      return Promise.resolve(queue.v.shift() ?? []);
    },
    { transaction: async () => [] },
  ),
}));

import { deleteUserData, nativeEvents } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { NATIVE_EVENT_HARD_LIMIT } from "@/lib/nativeEvents";

const last = () => calls[calls.length - 1];
const encrypted = (p: unknown) => typeof p === "string" && p.startsWith("enc:v1:");
const dbRow = (title: string, over: Record<string, unknown> = {}) => ({ id: 1, date: "2026-10-14", start_min: 600, end_min: 660, title: encrypt(title), kind: "plan", ...over });
beforeEach(() => { calls.length = 0; queue.v = []; });

describe("nativeEvents db layer", () => {
  it("add stores the title encrypted, returns it decrypted, and applies the per-day limit in the same statement", async () => {
    queue.v = [[dbRow("plain title")]];
    const row = await nativeEvents.add("me", { date: "2026-10-14", startMin: 600, endMin: 660, title: "plain title", kind: "plan" });
    expect(row).toEqual({ id: 1, date: "2026-10-14", endDate: "2026-10-14", allDay: false, startMin: 600, endMin: 660, title: "plain title", kind: "plan" });
    expect(last().params).toContain("plan");
    const c = last();
    expect(c.text).toContain("INSERT INTO native_event");
    expect(c.text).toContain("HAVING COUNT(*) <");
    expect(c.params).toContain(NATIVE_EVENT_HARD_LIMIT);
    expect(c.params.some(encrypted)).toBe(true);
    expect(c.params).not.toContain("plain title");
    expect(c.params).toContain("me");
  });

  it("add stores the last day and all-day flag, and reads a several-day row back", async () => {
    queue.v = [[dbRow("trip", { date: "2026-12-20", end_date: "2026-12-23", all_day: true, start_min: 0, end_min: 1440 })]];
    const row = await nativeEvents.add("me", { date: "2026-12-20", endDate: "2026-12-23", allDay: true, startMin: 0, endMin: 1440, title: "trip", kind: "appointment" });
    expect(row).toMatchObject({ date: "2026-12-20", endDate: "2026-12-23", allDay: true });
    expect(last().params).toContain("2026-12-23");
    expect(last().params).toContain(true);
  });

  it("reads a row from before several-day events (no last day) as one day", async () => {
    queue.v = [[dbRow("old", { end_date: "" })]];
    expect((await nativeEvents.range("me", "2026-10-14", "2026-10-15"))[0]).toMatchObject({ date: "2026-10-14", endDate: "2026-10-14", allDay: false });
  });

  it("add returns null when the limit blocks the insert", async () => {
    queue.v = [[]];
    expect(await nativeEvents.add("me", { date: "2026-10-14", startMin: 600, endMin: 660, title: "x", kind: "appointment" })).toBeNull();
  });

  it("range is [from, to) for one user, ordered, and decrypts titles", async () => {
    queue.v = [[dbRow("a"), dbRow("b", { id: 2, start_min: 700, end_min: 760 })]];
    const rows = await nativeEvents.range("me", "2026-10-14", "2026-10-15");
    expect(rows.map((r) => r.title)).toEqual(["a", "b"]);
    const c = last();
    expect(c.text).toContain("GREATEST(date, end_date) >=");
    expect(c.text).toMatch(/date < \?/);
    expect(c.text).toContain("ORDER BY date, start_min, id");
    expect(c.params).toEqual(["me", "2026-10-15", "2026-10-14"]); // date < to, last day >= from
  });

  it("month reads the calendar month of one user", async () => {
    queue.v = [[dbRow("m")]];
    expect((await nativeEvents.month("me", "2026-10")).map((r) => r.title)).toEqual(["m"]);
    expect(last().params).toEqual(["me", "2026-10-31", "2026-10-01"]); // starts by the month's end, ends on or after its start
  });

  it("update only touches rows of the same user, encrypts a new title, and is null for someone else's id", async () => {
    queue.v = [[dbRow("renamed")], []];
    expect((await nativeEvents.update("me", { id: 1, title: "renamed" }))?.title).toBe("renamed");
    expect(last().text).toContain('"user"=');
    expect(last().params.some(encrypted)).toBe(true);
    expect(last().params).not.toContain("renamed");
    expect(await nativeEvents.update("me", { id: 99, title: "x" })).toBeNull();
  });

  it("keeps how a plan block went, and forgets it when the block moves", async () => {
    queue.v = [[{ ...dbRow("x"), outcome: "over", extra_min: 30 }], [dbRow("x")], [dbRow("x")]];
    const r = await nativeEvents.update("me", { id: 1, outcome: "over", extraMin: 30 });
    expect(r).toMatchObject({ outcome: "over", extraMin: 30 });
    expect(last().params).toEqual(expect.arrayContaining(["over", 30]));
    await nativeEvents.update("me", { id: 1, date: "2026-10-15", startMin: 600, endMin: 660 });
    expect(last().params).toEqual(expect.arrayContaining(["", 0])); // moved: cleared
    await nativeEvents.update("me", { id: 1, title: "renamed" });
    expect(last().params.filter((p) => p === "" || p === 0)).toEqual([]); // renamed only: left alone
  });

  it("remove is scoped to the user and reports whether a row went away", async () => {
    queue.v = [[{ id: 1 }], []];
    expect(await nativeEvents.remove("me", 1)).toBe(true);
    expect(last().text).toContain('"user"=');
    expect(await nativeEvents.remove("me", 2)).toBe(false);
  });

  it("account deletion includes the native_event table", async () => {
    await deleteUserData("me");
    expect(calls.some((c) => c.text.includes('DELETE FROM native_event WHERE "user"='))).toBe(true);
  });
  it("setKindByTitle matches titles after decrypting, updates only those ids, and skips the update when none match", async () => {
    queue.v = [[{ id: 3, title: encrypt("운동") }, { id: 4, title: encrypt("치과") }, { id: 5, title: encrypt(" 운동 ") }], [{ id: 3 }, { id: 5 }]];
    expect(await nativeEvents.setKindByTitle("me", "운동", "plan")).toBe(2);
    expect(calls[0].params).toEqual(["me", "plan"]);
    expect(last().text).toMatch(/UPDATE native_event SET kind=/);
    expect(last().params).toEqual(["plan", "me", [3, 5]]);
    calls.length = 0;
    queue.v = [[{ id: 4, title: encrypt("치과") }]];
    expect(await nativeEvents.setKindByTitle("me", "운동", "plan")).toBe(0);
    expect(calls).toHaveLength(1);
  });
});
