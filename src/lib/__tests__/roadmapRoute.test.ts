import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ getUser: vi.fn(), list: vi.fn(), count: vi.fn(), own: vi.fn(), add: vi.fn(), update: vi.fn(), done: vi.fn(), remove: vi.fn(), savings: vi.fn(), savAfter: vi.fn(), next: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser: m.getUser }));
vi.mock("@/lib/db", () => ({
  roadmap: { list: m.list, count: m.count, ownNodes: m.own, add: m.add, update: m.update, setDone: m.done, remove: m.remove, savings: m.savings, setSavingAfter: m.savAfter, setNext: m.next },
}));

import { DELETE, GET, PATCH, POST } from "@/app/api/roadmap/route";

const req = (method: string, body?: unknown, qs = "") => new Request(`http://x/api/roadmap${qs}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const goal = { title: "10km 대회", area: "health", start: "2027-10-01", end: "", prec: "month", after: [] as number[] };

beforeEach(() => {
  vi.clearAllMocks();
  m.getUser.mockResolvedValue({ id: "me" });
  m.list.mockResolvedValue([{ id: 1, ...goal, done: false }]);
  m.savings.mockResolvedValue([{ id: 4, name: "비상금", created: "2027-01-03", due: "2027-06", done: false, target: 1_000_000, baseSaving: 200_000, baseInvest: 0, investValue: null, saving: 300_000, invest: 0, after: [2] }]);
  m.count.mockResolvedValue(1); m.add.mockResolvedValue(9); m.update.mockResolvedValue(true); m.done.mockResolvedValue(true);
  m.own.mockResolvedValue(new Set([1, 2, -4])); m.savAfter.mockResolvedValue(true);
});

describe("/api/roadmap", () => {
  it("401 before anything is read", async () => {
    m.getUser.mockResolvedValue(null);
    for (const r of [GET(), POST(req("POST", goal)), PATCH(req("PATCH", { id: 1, done: true })), DELETE(req("DELETE", undefined, "?id=1"))]) expect((await r).status).toBe(401);
    expect(m.list).not.toHaveBeenCalled();
  });

  it("GET gives the goals and the dated saving goals with only their share", async () => {
    const res = await GET();
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const b = await res.json();
    expect(b.items).toHaveLength(1);
    expect(b.savings).toEqual([{ id: 4, name: "비상금", created: "2027-01-03", due: "2027-06", done: false, share: 0.5, after: [2] }]);
  });

  it("POST adds a goal whose links are all the user's own", async () => {
    const res = await POST(req("POST", { ...goal, after: [1, -4] }));
    expect(res.status).toBe(201);
    expect(m.add).toHaveBeenCalledWith("me", { ...goal, after: [1, -4] });
  });

  it("POST refuses a link to someone else's goal, bad input, and past the limit", async () => {
    expect((await POST(req("POST", { ...goal, after: [77] }))).status).toBe(400);
    expect((await POST(req("POST", { ...goal, area: "x" }))).status).toBe(400);
    m.count.mockResolvedValue(200);
    expect((await POST(req("POST", goal))).status).toBe(400);
    expect(m.add).not.toHaveBeenCalled();
  });

  it("PATCH edits, marks done, and answers 404 for a goal that isn't the user's", async () => {
    expect((await PATCH(req("PATCH", { id: 2, ...goal, after: [2, 1] }))).status).toBe(200);
    expect(m.update).toHaveBeenCalledWith("me", 2, { ...goal, after: [1] });
    expect((await PATCH(req("PATCH", { id: 2, done: true }))).status).toBe(200);
    expect(m.done).toHaveBeenCalledWith("me", 2, true);
    m.update.mockResolvedValue(false);
    expect((await PATCH(req("PATCH", { id: 5, ...goal }))).status).toBe(404);
    expect((await PATCH(req("PATCH", { id: -1, done: true }))).status).toBe(400);
  });

  it("DELETE removes by id", async () => {
    expect((await DELETE(req("DELETE", undefined, "?id=3"))).status).toBe(200);
    expect(m.remove).toHaveBeenCalledWith("me", 3);
    expect((await DELETE(req("DELETE", undefined, "?id=x"))).status).toBe(400);
  });

  it("sets what a saving goal comes after: only its own goals, never itself", async () => {
    expect((await PATCH(req("PATCH", { saving: 4, after: [1, -4, 1] }))).status).toBe(200);
    expect(m.savAfter).toHaveBeenCalledWith("me", 4, [1]);
    expect((await PATCH(req("PATCH", { saving: 4, after: [99] }))).status).toBe(400);
    expect((await PATCH(req("PATCH", { saving: 0, after: [] }))).status).toBe(400);
    expect((await PATCH(req("PATCH", { saving: 4, after: "1" }))).status).toBe(400);
    m.savAfter.mockResolvedValue(false);
    expect((await PATCH(req("PATCH", { saving: 7, after: [] }))).status).toBe(404);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("sets what comes after a goal, saving goals included, only among the user's own", async () => {
    expect((await PATCH(req("PATCH", { next: -4, targets: [1, 2, -4, 1] }))).status).toBe(200);
    expect(m.next).toHaveBeenCalledWith("me", -4, [1, 2]);
    expect((await PATCH(req("PATCH", { next: 1, targets: [] }))).status).toBe(200);
    expect(m.next).toHaveBeenLastCalledWith("me", 1, []);
    expect((await PATCH(req("PATCH", { next: 1, targets: [99] }))).status).toBe(400);
    expect((await PATCH(req("PATCH", { next: 77, targets: [1] }))).status).toBe(400);
    expect((await PATCH(req("PATCH", { next: 0, targets: [] }))).status).toBe(400);
    expect(m.next).toHaveBeenCalledTimes(2);
  });
});
