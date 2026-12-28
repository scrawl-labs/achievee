import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, healDay, followPlan, add, update, one } = vi.hoisted(() => ({ getUser: vi.fn(), healDay: vi.fn(), followPlan: vi.fn(), add: vi.fn(), update: vi.fn(), one: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser }));
vi.mock("@/lib/planTodosDb", () => ({ healDay, followPlan }));
vi.mock("@/lib/db", () => ({ nativeEvents: { add, update, one } }));

import { POST as heal } from "@/app/api/plan-todos/route";
import { PATCH, POST } from "@/app/api/native-events/route";

const req = (method: string, b: unknown) => new Request("http://x", { method, body: JSON.stringify(b) });
const block = { id: 7, date: "2027-01-04", endDate: "2027-01-04", allDay: false, startMin: 600, endMin: 660, title: "SQL", kind: "plan" };
beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "me" });
  healDay.mockResolvedValue(2);
  add.mockResolvedValue(block);
  update.mockResolvedValue({ ...block, date: "2027-01-05" });
  one.mockResolvedValue(block);
});

describe("plan blocks keep their to-dos", () => {
  it("heals a day on request, for the signed-in user only", async () => {
    expect(await (await heal(req("POST", { date: "2027-01-04" }))).json()).toEqual({ added: 2 });
    expect(healDay).toHaveBeenCalledWith("me", "2027-01-04");
    expect((await heal(req("POST", { date: "soon" }))).status).toBe(400);
    getUser.mockResolvedValue(null);
    expect((await heal(req("POST", { date: "2027-01-04" }))).status).toBe(401);
    expect(healDay).toHaveBeenCalledTimes(1);
  });
  it("a new block brings its to-do, or the one it was dragged from", async () => {
    await POST(req("POST", { date: "2027-01-04", startMin: 600, endMin: 660, title: "SQL", kind: "plan" }));
    expect(followPlan).toHaveBeenLastCalledWith("me", null, block, undefined);
    await POST(req("POST", { date: "2027-01-04", startMin: 600, endMin: 660, title: "SQL", kind: "plan", todo: 12 }));
    expect(followPlan).toHaveBeenLastCalledWith("me", null, block, 12);
  });
  it("a moved block takes its to-do along; telling how it went does not touch it", async () => {
    await PATCH(req("PATCH", { id: 7, date: "2027-01-05" }));
    expect(followPlan).toHaveBeenLastCalledWith("me", block, { ...block, date: "2027-01-05" });
    followPlan.mockClear(); one.mockClear();
    await PATCH(req("PATCH", { id: 7, outcome: "done" }));
    expect(one).not.toHaveBeenCalled();
    expect(followPlan).not.toHaveBeenCalled();
  });
});
