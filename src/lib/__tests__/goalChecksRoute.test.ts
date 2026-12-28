import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, range, set } = vi.hoisted(() => ({ getUser: vi.fn(), range: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser }));
vi.mock("@/lib/db", () => ({ goalChecks: { range, set } }));

import { GET, PUT } from "@/app/api/goal-checks/route";

const put = (b: unknown) => PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(b) }));
beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "me" });
  range.mockResolvedValue([{ goal: 3, date: "2027-01-04" }]);
  set.mockResolvedValue(true);
});

describe("/api/goal-checks", () => {
  it("reads a week and ticks or unticks a day of the user's own goal", async () => {
    const res = await GET(new Request("http://x?from=2027-01-04&to=2027-01-10"));
    expect(await res.json()).toEqual([{ goal: 3, date: "2027-01-04" }]);
    expect(range).toHaveBeenCalledWith("me", "2027-01-04", "2027-01-10");
    expect((await put({ goal: 3, date: "2027-01-05", on: true })).status).toBe(200);
    expect(set).toHaveBeenCalledWith("me", 3, "2027-01-05", true);
    set.mockResolvedValueOnce(false);
    expect((await put({ goal: 4, date: "2027-01-05", on: false })).status).toBe(404);
  });
  it("refuses a bad range or body, and anyone signed out", async () => {
    expect((await GET(new Request("http://x?from=2027-01-10&to=2027-01-04"))).status).toBe(400);
    expect((await GET(new Request("http://x?from=2027-01-01&to=2027-06-01"))).status).toBe(400);
    expect((await put({ goal: "3", date: "2027-01-05", on: true })).status).toBe(400);
    expect((await put({ goal: 3, date: "nope", on: true })).status).toBe(400);
    expect((await put({ goal: 3, date: "2027-01-05" })).status).toBe(400);
    getUser.mockResolvedValue(null);
    expect((await GET(new Request("http://x?from=2027-01-04&to=2027-01-10"))).status).toBe(401);
    expect((await put({ goal: 3, date: "2027-01-05", on: true })).status).toBe(401);
    expect(set).not.toHaveBeenCalled();
  });
});
