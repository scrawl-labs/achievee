import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, pace } = vi.hoisted(() => ({ getUser: vi.fn(), pace: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getUser }));
vi.mock("@/lib/db", () => ({ nativeEvents: { pace } }));

import { GET } from "@/app/api/native-events/route";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "me" });
  pace.mockResolvedValue({ n: 4, planned: 240, actual: 300 });
});

describe("GET /api/native-events?pace", () => {
  it("answers how long the user's plan blocks really took since the given day", async () => {
    const res = await GET(new Request("http://x/api/native-events?pace&from=2026-11-30"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ n: 4, planned: 240, actual: 300 });
    expect(pace).toHaveBeenCalledWith("me", "2026-11-30");
  });
  it("checks sign-in first, then the query", async () => {
    getUser.mockResolvedValueOnce(null);
    expect((await GET(new Request("http://x/api/native-events?pace&from=2026-11-30"))).status).toBe(401);
    expect((await GET(new Request("http://x/api/native-events?pace&from=nope"))).status).toBe(400);
    expect((await GET(new Request("http://x/api/native-events?from=2026-11-30"))).status).toBe(400);
    expect(pace).not.toHaveBeenCalled();
  });
});
