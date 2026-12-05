import { describe, expect, it } from "vitest";
import { clearPersisted, isPersisted, readPersisted, removePersisted, writePersisted, type Store } from "../persistedCache";

function memStore(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
const DAY = 864e5;

describe("persistedCache", () => {
  it("keeps only the Google-backed reads", () => {
    expect(isPersisted("/api/events?from=2026-12-05&to=2026-12-19&tz=Asia%2FSeoul")).toBe(true);
    expect(isPersisted("/api/month?ym=2026-12&tz=Asia%2FSeoul")).toBe(true);
    expect(isPersisted("/api/expenses?from=2026-11-25&to=2026-12-25")).toBe(false);
    const s = memStore();
    writePersisted(s, "/api/expenses?from=a", [1], 0);
    expect(s.map.size).toBe(0);
  });

  it("gives back what was kept, until it is a week old", () => {
    const s = memStore(), u = "/api/events?from=a&to=b";
    writePersisted(s, u, [{ id: "n1" }], 1000);
    expect(readPersisted(s, u, 1000 + DAY)).toEqual([{ id: "n1" }]);
    expect(readPersisted(s, u, 1000 + 8 * DAY)).toBeUndefined();
    expect(s.map.size).toBe(0); // the stale entry is dropped on read
  });

  it("drops the oldest entries past the cap", () => {
    const s = memStore();
    for (let i = 0; i < 45; i++) writePersisted(s, `/api/month?ym=${i}`, i, i);
    expect(s.map.size).toBe(40);
    expect(readPersisted(s, "/api/month?ym=0", 50)).toBeUndefined();
    expect(readPersisted(s, "/api/month?ym=44", 50)).toBe(44);
  });

  it("forgets one URL, or everything, and leaves other storage alone", () => {
    const s = memStore();
    s.setItem("theme", "dark");
    writePersisted(s, "/api/month?ym=1", 1, 0);
    writePersisted(s, "/api/month?ym=2", 2, 0);
    removePersisted(s, "/api/month?ym=1");
    expect(readPersisted(s, "/api/month?ym=1", 0)).toBeUndefined();
    clearPersisted(s);
    expect([...s.map.keys()]).toEqual(["theme"]);
  });

  it("ignores a corrupt entry", () => {
    const s = memStore();
    s.setItem("ac:swr:v1:/api/month?ym=1", "{not json");
    expect(readPersisted(s, "/api/month?ym=1", 0)).toBeUndefined();
  });
});
