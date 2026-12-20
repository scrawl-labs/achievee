import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, month, wrange, erange } = vi.hoisted(() => ({ getUser: vi.fn(), month: vi.fn(), wrange: vi.fn(), erange: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser }));
vi.mock("@/lib/db", () => ({ diary: { month }, workouts: { range: wrange }, expenses: { range: erange } }));

import { GET } from "@/app/api/emotions/days/route";
const call = (qs: string) => GET(new Request(`http://x/api/emotions/days?${qs}`));

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "me" });
  month.mockResolvedValue([]); wrange.mockResolvedValue([]); erange.mockResolvedValue([]);
});

describe("GET /api/emotions/days", () => {
  it("answers each asked date with the diary's first line, workouts and expenses", async () => {
    month.mockImplementation(async (_u: string, ym: string) => ym === "2026-11"
      ? [{ date: "2026-11-30", mood: null, body: "월말.\n둘째 줄", emotions: [] }]
      : [{ date: "2026-12-02", mood: null, body: "회의가 많았다.", emotions: [] }, { date: "2026-12-01", mood: null, body: "안 물어본 날", emotions: [] }]);
    wrange.mockResolvedValue([{ id: 1, date: "2026-12-02", kind: "run", minutes: 30, memo: "비밀 메모" }]);
    erange.mockResolvedValue([{ id: 1, date: "2026-11-30", category: "transport", memo: "택시", amount: 18000, need: 1 }, { id: 2, date: "2026-12-01", category: "food", memo: "x", amount: 1, need: 0 }]);
    const j = await (await call("dates=2026-12-02,2026-11-30")).json();
    expect(j).toEqual([
      { date: "2026-11-30", line: "월말.", workouts: [], expenses: [{ memo: "택시", category: "transport", amount: 18000, need: true }] },
      { date: "2026-12-02", line: "회의가 많았다.", workouts: [{ kind: "run", minutes: 30 }], expenses: [] },
    ]);
    expect(wrange).toHaveBeenCalledWith("me", "2026-11-30", "2026-12-03");
    expect(month.mock.calls.map((c) => c[1]).sort()).toEqual(["2026-11", "2026-12"]);
  });
  it("is unauthorized without a user and rejects bad or too many dates", async () => {
    getUser.mockResolvedValueOnce(null);
    expect((await call("dates=2026-12-01")).status).toBe(401);
    expect((await call("dates=")).status).toBe(400);
    expect((await call("dates=2026-13-01x")).status).toBe(400);
    const many = Array.from({ length: 32 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`).join(",");
    expect((await call(`dates=${many}`)).status).toBe(400);
  });
});
