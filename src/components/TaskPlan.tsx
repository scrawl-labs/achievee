"use client";
import { useEffect, useMemo, useState } from "react";
import { addDays, dow, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import { nativeIdOf, type Outcome } from "@/lib/nativeEvents";
import type { DayEvent } from "@/lib/types";
import { isPlan, nextFreeSlot, sameTitle } from "@/lib/weekPlan";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useNativeEvents } from "./useNativeEvents";
import { invalidate } from "./useApi";
import { hhmm, nowMinutes } from "./TimeGrid";
import { useI18n } from "./I18n";
import { useDur } from "./useDur";

type Slot = { date: string; startMin: number; endMin: number };

const healed = new Set<string>();
function healOnce(date: string) {
  if (healed.has(date)) return;
  healed.add(date);
  void fetch("/api/plan-todos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date }) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { added?: number } | null) => { if (j?.added) { invalidate("/api/todos"); invalidate("/api/month"); } })
    .catch(() => healed.delete(date));
}

/**
 * A to-do with a time is a plan: a plan block on its day with the same title (drawn on the grid, dropped from the
 * to-do, or put in from next week's plan). This links the two for a day's to-do list: the block's time under the to-do,
 * the one going on now, and one whose time went by unticked, which can be tried again at the next free time or let go
 * for this week. Ticking the to-do tells the block it was done.
 */
export function useTaskPlans(date: string) {
  const today = todayStr();
  // the week ahead too, to find a free time in; a day long past only shows times
  const recent = date >= addDays(today, -6);
  const { events } = useEvents(date, recent ? addDays(date < today ? today : date, 8) : addDays(date, 1));
  const own = useNativeEvents();
  const one = useGoals("week", mondayOf(date)).rows.find((g) => g.one && !g.done);
  const [now, setNow] = useState(() => nowMinutes(new Date()));
  useEffect(() => { const id = setInterval(() => setNow(nowMinutes(new Date())), 30_000); return () => clearInterval(id); }, []);
  const [told, setTold] = useState<Record<string, Outcome | "">>({}); // shown at once, before the refetch lands
  const [open, setOpen] = useState<string | null>(null);               // block whose "try again" is open

  const blocks = useMemo(() => (events ?? []).filter((e) => e.date === date && isPlan(e)).sort((a, b) => a.startMin - b.startMin), [events, date]);
  // blocks made before each one kept a to-do: the server adds the missing ones, once per day a session
  const hasBlocks = blocks.length > 0;
  useEffect(() => { if (hasBlocks) healOnce(date); }, [hasBlocks, date]);
  const outcomeOf = (e: DayEvent) => (e.id in told ? told[e.id] || undefined : e.outcome);

  const tell = async (e: DayEvent, outcome: Outcome | "", extraMin?: number) => {
    const id = nativeIdOf(e);
    if (id === null) return;
    const before = told[e.id];
    setTold((m) => ({ ...m, [e.id]: outcome }));
    if (!(await own.update({ id, outcome, ...(outcome === "over" ? { extraMin } : {}) }))) setTold((m) => { const n = { ...m }; if (before === undefined) delete n[e.id]; else n[e.id] = before; return n; });
  };

  return {
    /** The plan block behind a to-do (the first one not done yet, if there are several). */
    of: (text: string) => {
      const mine = blocks.filter((e) => sameTitle(e.title, text));
      const e = mine.find((x) => outcomeOf(x) !== "done" && outcomeOf(x) !== "over") ?? mine[0];
      if (!e) return null;
      const st = outcomeOf(e);
      const end = date < today ? -1 : date > today ? 24 * 60 + 1 : now; // where "now" falls on that day
      return {
        e, outcome: st, extraMin: e.extraMin,
        live: !st && e.startMin <= end && end < e.endMin,
        past: end >= e.endMin,
        one: !!one && sameTitle(one.text, e.title),
        open: open === e.id,
        // the next free time from now, kept clear of every other block (done once it is asked for)
        next: (): Slot | null => (recent ? nextFreeSlot((events ?? []).filter((x) => x.id !== e.id), e.endMin - e.startMin, today, now) : null),
      };
    },
    /** The to-do was ticked or unticked: so was its plan block. */
    checked: (text: string, done: boolean) => {
      const e = blocks.find((x) => sameTitle(x.title, text) && (done ? !outcomeOf(x) || outcomeOf(x) === "missed" || outcomeOf(x) === "skipped" : outcomeOf(x) === "done" || outcomeOf(x) === "over"));
      if (!e) return;
      setOpen(null);
      void tell(e, done ? "done" : "");
    },
    toggleRetry: (e: DayEvent) => setOpen((o) => (o === e.id ? null : e.id)),
    skip: (e: DayEvent) => { setOpen(null); void tell(e, "skipped"); },
    /** Moves the block (and its to-do, to the new day) to `at`. It gets asked about again after its new time. */
    retry: async (e: DayEvent, at: Slot) => {
      const id = nativeIdOf(e);
      if (id === null) return false;
      setOpen(null);
      return own.update({ id, date: at.date, endDate: at.date, startMin: at.startMin, endMin: at.endMin });
    },
    now: date === today ? now : null,
    today,
  };
}
export type TaskPlans = ReturnType<typeof useTaskPlans>;
export type TaskPlan = NonNullable<ReturnType<TaskPlans["of"]>>;

/** The line under a to-do that has a time: when, how it is going, and the small questions that go with it. */
export function TaskPlanLine({ p, plans, done }: { p: TaskPlan; plans: TaskPlans; done: boolean }) {
  const { t, fmt } = useI18n();
  const dur = useDur();
  const { e } = p;
  const len = e.endMin - e.startMin;
  const day = (d: string) => (d === plans.today ? t("tp.today") : d === addDays(plans.today, 1) ? t("tp.tomorrow") : fmt.weekdayShort(dow(d)));
  const late = !done && p.past && p.outcome !== "skipped";
  const next = p.open ? p.next() : null;
  const live = p.live && !done && plans.now !== null;
  return (
    <div className="tpl">
      <small className="tpl-m num">
        {live && <><b className="tpl-now">{t("tp.nowShort")}</b>{", "}</>}
        <span className={late ? "tpl-late" : undefined}>{hhmm(e.startMin)} – {hhmm(e.endMin)}{late && `, ${t("tp.late")}`}</span>
        {p.outcome === "skipped" && !done && `, ${t("tp.skipped")}`}
        {done && p.outcome === "over" && `, ${t("tp.overBy", { d: dur(p.extraMin ?? 0) })}`}
        {p.one && <>, <em>{t("tp.oneTag")}</em></>}
        {late && !p.open && <button type="button" className="tpl-link" onClick={() => plans.toggleRetry(e)}>{t("tp.retryOpen")}</button>}
      </small>
      {live && plans.now !== null && (
        <>
          <div className="tp-bar" aria-hidden="true"><i style={{ width: `${Math.round(((plans.now - e.startMin) / len) * 100)}%` }} /></div>
          <div className="tp-live"><span>{t("tp.left", { d: dur(e.endMin - plans.now) })}</span><span>{t("tp.until", { t: hhmm(e.endMin) })}</span></div>
        </>
      )}
      {p.open && late && (
        <div className="tp-ask tp-re">
          <p className="tp-next">{next ? <>{t("tp.next")} <b className="num">{day(next.date)} {hhmm(next.startMin)} – {hhmm(next.endMin)}</b></> : t("tp.noSlot")}</p>
          <div className="tp-opts">
            {next && <button type="button" className="go" onClick={() => void plans.retry(e, next)}>{t("tp.retry")}</button>}
            <button type="button" onClick={() => plans.skip(e)}>{t("tp.skip")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
