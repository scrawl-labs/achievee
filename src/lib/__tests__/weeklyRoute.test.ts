import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, list, add, remove } = vi.hoisted(() => ({ getUser: vi.fn(), list: vi.fn(), add: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser }));
vi.mock("@/lib/db", () => ({ weeklyPlans: { list, add, remove } }));

import { DELETE, GET, POST } from "@/app/api/weekly/route";

const post = (b: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(b) }));
beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "me" });
  list.mockResolvedValue([]);
  add.mockImplementation(async (_u: string, w: object) => ({ id: 9, ...w }));
});

describe("/api/weekly", () => {
  it("lists, adds and removes the user's own templates", async () => {
    expect((await GET()).status).toBe(200);
    expect(list).toHaveBeenCalledWith("me");
    const res = await post({ title: "운동", dow: 1, startMin: 420, endMin: 480 });
    expect(res.status).toBe(201);
    expect(add).toHaveBeenCalledWith("me", { title: "운동", dow: 1, startMin: 420, endMin: 480 });
    expect((await DELETE(new Request("http://x?id=9"))).status).toBe(200);
    expect(remove).toHaveBeenCalledWith("me", 9);
  });
  it("refuses a bad body, a full list, a bad id, and anyone signed out", async () => {
    expect((await post({ title: "x", dow: 9, startMin: 0, endMin: 60 })).status).toBe(400);
    add.mockResolvedValueOnce(null);
    expect((await post({ title: "x", dow: 1, startMin: 0, endMin: 60 })).status).toBe(400);
    expect((await DELETE(new Request("http://x?id=abc"))).status).toBe(400);
    getUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await post({ title: "x", dow: 1, startMin: 0, endMin: 60 })).status).toBe(401);
    expect(remove).not.toHaveBeenCalled();
  });
});
