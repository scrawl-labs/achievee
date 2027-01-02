"use client";
import { browserTz, todayStr } from "@/lib/clientTime";
import type { RoutineInput, RoutineRow } from "@/lib/routines";
import { invalidate, useApi } from "./useApi";

const NONE: RoutineRow[] = [];
const json = { "Content-Type": "application/json" };

/**
 * The user's routines. A change puts things in or takes them out of the calendar and the to-dos, so those caches are
 * refreshed too. Each write resolves true when the server accepted it.
 */
export function useRoutines() {
  const { data, reload, error } = useApi<RoutineRow[]>("/api/routines");
  const done = () => {
    invalidate("/api/routines"); invalidate("/api/events"); invalidate("/api/month"); invalidate("/api/todos");
    void reload();
  };
  const send = async (method: string, url: string, body?: unknown): Promise<boolean> => {
    try {
      const r = await fetch(url, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.ok) done();
      return r.ok;
    } catch { return false; }
  };
  const today = () => todayStr();
  return {
    rows: data ?? NONE, ready: data !== undefined, failed: !!error,
    add: (r: RoutineInput) => send("POST", "/api/routines", { ...r, today: today(), tz: browserTz() }),
    update: (id: number, r: RoutineInput) => send("PATCH", "/api/routines", { id, ...r, today: today() }),
    remove: (id: number) => send("DELETE", `/api/routines?id=${id}&today=${today()}`),
  };
}
export type Routines = ReturnType<typeof useRoutines>;
