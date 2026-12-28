import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getUser: vi.fn(), range: vi.fn(), setFixed: vi.fn(), iSlim: vi.fn(), sSlim: vi.fn(), overrides: vi.fn(),
  scopes: vi.fn(), noteAdd: vi.fn(), goalSums: vi.fn(), goalSets: vi.fn(), sAdd: vi.fn(), sUpdate: vi.fn(),
  gList: vi.fn(), gCount: vi.fn(), gAdd: vi.fn(), gUpdate: vi.fn(), gValue: vi.fn(), gDone: vi.fn(), gRemove: vi.fn(), gDefault: vi.fn(), gSetDefault: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getUser: m.getUser }));
vi.mock("@/lib/db", () => ({
  expenses: { range: m.range, setFixed: m.setFixed }, income: { slim: m.iSlim },
  savings: { slim: m.sSlim, goalSums: m.goalSums, goalSets: m.goalSets, add: m.sAdd, update: m.sUpdate, range: vi.fn(), remove: vi.fn() },
  settings: { startOverrides: m.overrides },
  moneyNotes: { scopes: m.scopes, add: m.noteAdd, fp: (k: string) => `fp:${k}` },
  moneyGoals: { list: m.gList, count: m.gCount, add: m.gAdd, update: m.gUpdate, setValue: m.gValue, setDone: m.gDone, remove: m.gRemove, defaultGoal: m.gDefault, setDefaultGoal: m.gSetDefault },
}));

import * as check from "@/app/api/money/check/route";
import * as goals from "@/app/api/money/goals/route";
import * as sav from "@/app/api/savings/route";

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const row = (id: number, date: string, memo: string, amount: number, category = "culture") => ({ id, date, memo, amount, category, need: 1 });

beforeEach(() => {
  vi.clearAllMocks();
  m.getUser.mockResolvedValue({ id: "me" });
  m.overrides.mockResolvedValue({});
  m.iSlim.mockResolvedValue([]); m.sSlim.mockResolvedValue([]); m.scopes.mockResolvedValue([]);
  m.range.mockResolvedValue([
    row(1, "2026-09-14", "넷플릭스", 17000), row(2, "2026-10-14", "넷플릭스", 17000), row(3, "2026-11-14", "넷플릭스", 17000),
    row(4, "2026-09-26", "통신비", 55000, "fixed"), row(5, "2026-10-26", "통신비", 55000, "fixed"), row(6, "2026-11-26", "통신비", 55000, "fixed"),
    row(7, "2026-12-01", "월세", 450000, "fixed"), row(8, "2026-11-01", "월세", 450000, "fixed"),
  ]);
  m.gList.mockResolvedValue([{ id: 3, name: "여행", tier: "short", target: 1_000_000, due: "2027-05", baseSaving: 0, baseInvest: 0, investValue: null, done: false }, { id: 4, name: "전세", tier: "mid", target: 0, due: "", baseSaving: 0, baseInvest: 0, investValue: null, done: false }]);
  m.goalSets.mockResolvedValue({ sets: [{ goals: [3, 4], current: 50000 }], shared: { saving: 120000, invest: 0 } });
  m.goalSums.mockResolvedValue([{ goal: 3, saving: 300000, invest: 0, recent: 200000, current: 100000 }, { goal: null, saving: 50000, invest: 0, recent: 0, current: 50000 }]);
  m.gDefault.mockResolvedValue(4); m.gCount.mockResolvedValue(2); m.gAdd.mockResolvedValue(9);
});

describe("GET /api/money/check", () => {
  const call = (qs: string) => check.GET(new Request(`http://x/api/money/check?${qs}`));

  it("reads four periods once and answers recurring variable costs, missing fixed ones and this period's fixed costs", async () => {
    const res = await call("anchor=2026-12-20&startDay=1&today=2026-12-28");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const body = await res.json();
    expect(m.range).toHaveBeenCalledWith("me", "2026-09-01", "2027-01-01");
    expect(body.periods).toHaveLength(4);
    expect(body.recurring.map((r: { key: string; ids: number[] }) => [r.key, r.ids])).toEqual([["넷플릭스", [1, 2, 3]]]);
    expect(body.missing.map((r: { key: string; date: string }) => [r.key, r.date])).toEqual([["통신비", "2026-12-26"]]);
    expect(body.fixed).toEqual([{ key: "월세", memo: "월세", amount: 450000, prev: 450000 }]);
  });

  it("leaves out what the user already answered, matched by fingerprint", async () => {
    m.scopes.mockResolvedValue([{ fp: "fp:넷플릭스", scope: "variable" }, { fp: "fp:통신비", scope: "skip:2026-12-01" }]);
    const body = await (await call("anchor=2026-12-20&startDay=1&today=2026-12-28")).json();
    expect(m.scopes).toHaveBeenCalledWith("me", ["variable", "skip:2026-12-01"]);
    expect(body.recurring).toEqual([]);
    expect(body.missing).toEqual([]);
  });

  it.each([["no anchor", ""], ["bad today", "anchor=2026-12-20&today=soon"], ["start day 29", "anchor=2026-12-20&startDay=29"]])("rejects %s", async (_n, qs) => {
    expect((await call(qs)).status).toBe(400);
    expect(m.range).not.toHaveBeenCalled();
  });

  it("is unauthorized without a user", async () => {
    m.getUser.mockResolvedValue(null);
    expect((await call("anchor=2026-12-20")).status).toBe(401);
  });
});

describe("POST /api/money/check", () => {
  const post = (body: unknown) => check.POST(new Request("http://x/api/money/check", json(body)));
  it("moves rows to fixed, remembers 'variable' and 'not this period' by memo key", async () => {
    expect((await post({ action: "fixed", ids: [1, 2, 3] })).status).toBe(200);
    expect(m.setFixed).toHaveBeenCalledWith("me", [1, 2, 3]);
    expect((await post({ action: "variable", key: "Netflix " })).status).toBe(200);
    expect(m.noteAdd).toHaveBeenCalledWith("me", "netflix", "variable");
    expect((await post({ action: "skip", key: "통신비", period: "2026-12-01" })).status).toBe(200);
    expect(m.noteAdd).toHaveBeenCalledWith("me", "통신비", "skip:2026-12-01");
  });
  it.each([
    ["no ids", { action: "fixed", ids: [] }], ["bad id", { action: "fixed", ids: [1, "2"] }], ["too many ids", { action: "fixed", ids: Array.from({ length: 61 }, (_, i) => i + 1) }],
    ["unknown action", { action: "delete", key: "abc" }], ["short key", { action: "variable", key: "a" }], ["skip without period", { action: "skip", key: "통신비" }],
  ])("rejects %s", async (_n, body) => {
    expect((await post(body)).status).toBe(400);
    expect(m.setFixed).not.toHaveBeenCalled();
    expect(m.noteAdd).not.toHaveBeenCalled();
  });
});

describe("/api/money/goals", () => {
  it("answers each goal with its sums, this period's savings under no goal, and the default goal", async () => {
    const res = await goals.GET(new Request("http://x/api/money/goals?anchor=2026-12-20&startDay=25"));
    const body = await res.json();
    expect(m.goalSums).toHaveBeenCalledWith("me", "2026-08-25", "2026-11-25", "2026-12-25");
    expect(body.goals[0].sums).toEqual({ saving: 300000, invest: 0, recent: 200000, current: 100000 });
    expect(body.goals[1].sums).toEqual({ saving: 0, invest: 0, recent: 0, current: 0 });
    expect(m.goalSets).toHaveBeenCalledWith("me", "2026-11-25", "2026-12-25");
    expect(body.sets).toEqual([{ goals: [3, 4], current: 50000 }]);
    expect(body.shared).toEqual({ saving: 120000, invest: 0 });
    expect(body).toMatchObject({ loose: 50000, defaultGoal: 4, period: { from: "2026-11-25", to: "2026-12-25" } });
  });

  it("creates a goal, and refuses a bad one or one past the limit", async () => {
    const res = await goals.POST(new Request("http://x", json({ name: "노후", tier: "long" })));
    expect(await res.json()).toEqual({ id: 9 });
    expect(m.gAdd).toHaveBeenCalledWith("me", expect.objectContaining({ name: "노후", tier: "long", target: 0, due: "" }));
    expect((await goals.POST(new Request("http://x", json({ name: "", tier: "long" })))).status).toBe(400);
    m.gCount.mockResolvedValue(30);
    expect((await goals.POST(new Request("http://x", json({ name: "x", tier: "long" })))).status).toBe(400);
  });

  it("patches a value, files a goal away, and carries it on to one of the user's own goals only", async () => {
    const patch = (b: unknown) => goals.PATCH(new Request("http://x", { ...json(b), method: "PATCH" }));
    expect((await patch({ id: 3, value: 6_600_000 })).status).toBe(200);
    expect(m.gValue).toHaveBeenCalledWith("me", 3, 6_600_000);
    expect((await patch({ id: 3, value: null })).status).toBe(200);
    expect((await patch({ id: 3, value: -5 })).status).toBe(400);
    expect((await patch({ id: 3, carry: 4 })).status).toBe(200);
    expect(m.gDone).toHaveBeenCalledWith("me", 3, true);
    expect(m.gSetDefault).toHaveBeenCalledWith("me", 4);
    m.gDone.mockClear();
    expect((await patch({ id: 3, carry: 99 })).status).toBe(400);
    expect((await patch({ id: 3, carry: 3 })).status).toBe(400);
    expect(m.gDone).not.toHaveBeenCalled();
    expect((await patch({ id: 3, done: "yes" })).status).toBe(400);
    expect((await patch({ id: 3, name: "여행", tier: "short", target: 2_000_000 })).status).toBe(200);
    expect(m.gUpdate).toHaveBeenCalledWith("me", 3, expect.objectContaining({ target: 2_000_000 }));
  });
});

describe("/api/savings goal link", () => {
  it("files a new row under several goals, one (older clients), or none, and rejects malformed goals", async () => {
    const body = { date: "2026-12-20", kind: "saving", memo: "", amount: 100000 };
    expect((await sav.POST(new Request("http://x", json({ ...body, goals: [4, 3, 4] })))).status).toBe(200);
    expect(m.sAdd).toHaveBeenLastCalledWith("me", "2026-12-20", "saving", "", 100000, [3, 4]);
    expect((await sav.POST(new Request("http://x", json({ ...body, goal: 3 })))).status).toBe(200);
    expect(m.sAdd).toHaveBeenLastCalledWith("me", "2026-12-20", "saving", "", 100000, [3]);
    expect((await sav.POST(new Request("http://x", json(body)))).status).toBe(200);
    expect(m.sAdd).toHaveBeenLastCalledWith("me", "2026-12-20", "saving", "", 100000, []);
    expect((await sav.POST(new Request("http://x", json({ ...body, goal: "trip" })))).status).toBe(400);
    expect((await sav.POST(new Request("http://x", json({ ...body, goals: [3, "trip"] })))).status).toBe(400);
    expect((await sav.POST(new Request("http://x", json({ ...body, goals: 3 })))).status).toBe(400);
    expect((await sav.POST(new Request("http://x", json({ ...body, goals: Array.from({ length: 31 }, (_, i) => i + 1) })))).status).toBe(400);
  });
  it("keeps a row's goals on edit unless they are sent", async () => {
    const body = { id: 5, date: "2026-12-20", kind: "invest", memo: "", amount: 100000 };
    await sav.PATCH(new Request("http://x", { ...json(body), method: "PATCH" }));
    expect(m.sUpdate).toHaveBeenLastCalledWith("me", 5, expect.objectContaining({ goals: undefined }));
    await sav.PATCH(new Request("http://x", { ...json({ ...body, goals: [] }), method: "PATCH" }));
    expect(m.sUpdate).toHaveBeenLastCalledWith("me", 5, expect.objectContaining({ goals: [] }));
    await sav.PATCH(new Request("http://x", { ...json({ ...body, goal: null }), method: "PATCH" }));
    expect(m.sUpdate).toHaveBeenLastCalledWith("me", 5, expect.objectContaining({ goals: [] }));
  });
});
