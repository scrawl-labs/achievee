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
import { useTasksRange } from "./useTasksRange";
import { hhmm, nowMinutes } from "./TimeGrid";
import { useI18n } from "./I18n";
import { useDur } from "./useDur";
import { invalidate } from "./useApi";

const EXTRAS = [15, 30, 60, 120];

/**
 * Beside today's schedule: the plan block going on now (with the time left) and those whose time is up, which ask once
 * how it went (done / took longer, and how much / didn't get to it). One not done this week (today or earlier) offers the
 * next free time in the coming days to try again, or to let it go for this week. The grid already shows every block, so
 * the rest stay out; nothing shows when there is nothing to say. What is told here later teaches how long things take.
 */
export default function TodayPlan() {
  const { t } = useI18n();
  const dur = useDur();
  const today = todayStr();
  const monday = mondayOf(today);
  const { events } = useEvents(monday, addDays(today, 8)); // this week so far, and the week ahead to find a free time in
  const own = useNativeEvents();
  const tasks = useTasksRange(monday, today);
  const one = useGoals("week", monday).rows.find((g) => g.one && !g.done);
  const { fmt } = useI18n();
  const [now, setNow] = useState(() => nowMinutes(new Date()));
  useEffect(() => { const id = setInterval(() => setNow(nowMinutes(new Date())), 30_000); return () => clearInterval(id); }, []);
  const [asking, setAsking] = useState<{ id: string; over: boolean } | null>(null);
  const [told, setTold] = useState<Record<string, { outcome?: Outcome; extraMin?: number }>>({}); // shown at once, before the refetch lands
  const [moved, setMoved] = useState<{ id: string; title: string; at: string }[]>([]); // tried again at another time, just now

  const all = useMemo(() => (events ?? []).filter((e) => e.date >= monday && e.date <= today && isPlan(e))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin), [events, monday, today]);
  const outcomeOf = (e: DayEvent) => (e.id in told ? told[e.id].outcome : e.outcome);
  // today's going on now or waiting for an answer, this week's not done yet, and whatever was answered just now here
  const blocks = all.filter((e) => !moved.some((m) => m.id === e.id) && (e.id in told || asking?.id === e.id || outcomeOf(e) === "missed"
    || (e.date === today && !e.outcome && e.startMin <= now)));
  if (blocks.length === 0 && moved.length === 0) return null;

  // a free time for each block not done, one after another, so two of them are never offered the same hour
  const offers = new Map<string, ReturnType<typeof nextFreeSlot>>();
  {
    const taken: DayEvent[] = [];
    for (const e of blocks) {
      if (outcomeOf(e) !== "missed" || asking?.id === e.id) continue;
      const at = nextFreeSlot([...(events ?? []).filter((x) => x.id !== e.id), ...taken], e.endMin - e.startMin, today, now);
      offers.set(e.id, at);
      if (at) taken.push({ ...e, id: `${e.id}:offer`, ...at, allDay: false });
    }
  }
  const day = (d: string) => (d === today ? t("tp.today") : d === addDays(today, 1) ? t("tp.tomorrow") : d === addDays(today, -1) ? t("tp.yesterday") : fmt.weekdayShort(dow(d)));
  const retry = async (e: DayEvent, at: { date: string; startMin: number; endMin: number }) => {
    const id = nativeIdOf(e);
    if (id === null) return;
    const label = `${day(at.date)} ${hhmm(at.startMin)}`;
    setMoved((m) => [...m, { id: e.id, title: e.title, at: label }]);
    // moving clears how it went: it gets asked again after its new time
    if (!(await own.update({ id, date: at.date, endDate: at.date, startMin: at.startMin, endMin: at.endMin }))) { setMoved((m) => m.filter((x) => x.id !== e.id)); return; }
    // its to-do goes along to the new day
    const task = (tasks.byDate[e.date] ?? []).find((x) => x.source === "own" && !x.done && sameTitle(x.text, e.title));
    if (task?.source === "own" && at.date !== e.date) {
      await fetch("/api/todos", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: task.id, date: at.date }) }).catch(() => null);
      invalidate("/api/todos"); invalidate("/api/month");
    }
  };

  const tell = async (e: DayEvent, outcome: Outcome | "", extraMin?: number) => {
    const id = nativeIdOf(e);
    if (id === null) return;
    setAsking(null);
    setTold((m) => ({ ...m, [e.id]: { outcome: outcome || undefined, extraMin } }));
    if (!(await own.update({ id, outcome, ...(outcome === "over" ? { extraMin } : {}) }))) { setTold((m) => { const n = { ...m }; delete n[e.id]; return n; }); return; }
    // the to-do of the same title follows: done (or done late) ticks it, didn't get to it unticks it
    const task = (tasks.byDate[e.date] ?? []).find((x) => x.source === "own" && sameTitle(x.text, e.title));
    const done = outcome === "done" || outcome === "over";
    if (task?.source === "own" && outcome && task.done !== done) tasks.toggle(task.id, done);
  };

  return (
    <section className="tp" aria-labelledby="tp-title">
      <div className="tp-head">
        <h4 id="tp-title">{t("tp.title")}</h4>
      </div>
      <ul>
        {blocks.map((e) => {
          const st = e.id in told ? told[e.id] : { outcome: e.outcome, extraMin: e.extraMin };
          const earlier = e.date !== today;
          const len = e.endMin - e.startMin;
          const live = !earlier && !st.outcome && e.startMin <= now && now < e.endMin;
          const due = !st.outcome && (earlier || now >= e.endMin);
          const again = offers.has(e.id) ? offers.get(e.id) ?? null : undefined;
          const isOne = !!one && sameTitle(one.text, e.title);
          const ask = asking?.id === e.id ? asking : due ? { id: e.id, over: false } : null;
          const told2 = st.outcome === "done" ? t("tp.done") : st.outcome === "over" ? t("tp.overBy", { d: dur(st.extraMin ?? 0) })
            : st.outcome === "missed" ? t("tp.missed") : st.outcome === "skipped" ? t("tp.skipped") : null;
          return (
            <li key={e.id} className={`tp-row${live ? " now" : ""}${st.outcome === "done" || st.outcome === "over" ? " done" : ""}${st.outcome === "missed" || st.outcome === "skipped" ? " missed" : ""}`}>
              <span className="tp-t num">{hhmm(e.startMin)}</span>
              <div className="tp-body">
                {live && <span className="tp-now">{t("tp.now")}</span>}
                <b>{e.title || t("common.untitled")}</b>
                <small>
                  {earlier ? `${day(e.date)} ${hhmm(e.startMin)} – ${hhmm(e.endMin)}`
                    : live ? `${hhmm(e.startMin)} – ${hhmm(e.endMin)}` : due && asking?.id !== e.id ? t("tp.past") : `${hhmm(e.startMin)} – ${hhmm(e.endMin)}`}
                  {isOne && <>, <em>{t("tp.oneTag")}</em></>}
                </small>
                {live && (
                  <>
                    <div className="tp-bar" aria-hidden="true"><i style={{ width: `${Math.round(((now - e.startMin) / len) * 100)}%` }} /></div>
                    <div className="tp-live"><span>{t("tp.left", { d: dur(e.endMin - now) })}</span><span>{t("tp.until", { t: hhmm(e.endMin) })}</span></div>
                  </>
                )}
                {told2 && asking?.id !== e.id && (
                  <button type="button" className="tp-told" aria-label={`${told2}, ${t("tp.redo")}`} onClick={() => setAsking({ id: e.id, over: false })}>{told2}</button>
                )}
                {again !== undefined && (
                  <div className="tp-ask tp-re">
                    <p className="tp-next">{again ? <>{t("tp.next")} <b className="num">{day(again.date)} {hhmm(again.startMin)} – {hhmm(again.endMin)}</b></> : t("tp.noSlot")}</p>
                    <div className="tp-opts">
                      {again && <button type="button" className="go" onClick={() => void retry(e, again)}>{t("tp.retry")}</button>}
                      <button type="button" onClick={() => void tell(e, "skipped")}>{t("tp.skip")}</button>
                    </div>
                  </div>
                )}
                {ask && (
                  <div className="tp-ask">
                    <p>{ask.over ? t("tp.howMuch") : t("tp.ask")}</p>
                    <div className="tp-opts">
                      {ask.over
                        ? EXTRAS.map((m) => <button key={m} type="button" onClick={() => void tell(e, "over", m)}>+{dur(m)}</button>)
                        : (
                          <>
                            <button type="button" onClick={() => void tell(e, "done")}>{t("tp.done")}</button>
                            <button type="button" onClick={() => setAsking({ id: e.id, over: true })}>{t("tp.over")}</button>
                            <button type="button" onClick={() => void tell(e, "missed")}>{t("tp.missed")}</button>
                          </>
                        )}
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
        {moved.map((m) => (
          <li key={m.id} className="tp-row moved">
            <span className="tp-t num" />
            <div className="tp-body"><b>{m.title || t("common.untitled")}</b><small>{t("tp.moved", { at: m.at })}</small></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
