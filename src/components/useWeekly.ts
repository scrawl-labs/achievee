"use client";
import { dow } from "@/lib/dates";
import { templateOf, type WeeklyRow } from "@/lib/weekly";
import { invalidate, useApi } from "./useApi";

export type WeeklyBlock = { title: string; date: string; startMin: number; endMin: number };
const NONE: WeeklyRow[] = [];

/** The user's "every week" templates, and keeping one in step with a plan block (see lib/weekly). */
export function useWeekly() {
  const { data, reload } = useApi<WeeklyRow[]>("/api/weekly");
  const rows = data ?? NONE;
  const send = async (method: string, url: string, body?: unknown) => {
    try {
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return r.ok;
    } catch { return false; }
  };
  const done = () => { invalidate("/api/weekly"); void reload(); };
  return {
    rows, ready: data !== undefined,
    /** Whether this block comes back every week. */
    is: (e: WeeklyBlock) => !!templateOf(rows, e),
    /**
     * After a block was saved: `on` keeps (or makes) a template for how it is now (`after`); a template for how it was
     * (`before`, null for a new block) goes when it is off or the title, weekday or time changed.
     */
    sync: async (before: WeeklyBlock | null, after: WeeklyBlock, on: boolean) => {
      const old = before && templateOf(rows, before), now = templateOf(rows, after);
      let ok = true;
      if (old && (!on || old !== now)) ok = await send("DELETE", `/api/weekly?id=${old.id}`);
      if (ok && on && !now) ok = await send("POST", "/api/weekly", { title: after.title, dow: dow(after.date), startMin: after.startMin, endMin: after.endMin });
      done();
      return ok;
    },
    /** Stop repeating (every weekday of a group at once). */
    remove: async (ids: readonly number[]) => {
      const ok = (await Promise.all(ids.map((id) => send("DELETE", `/api/weekly?id=${id}`)))).every(Boolean);
      done();
      return ok;
    },
  };
}
export type Weekly = ReturnType<typeof useWeekly>;
