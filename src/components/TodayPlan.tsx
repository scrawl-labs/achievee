"use client";
import { useEffect, useMemo, useState } from "react";
import { addDays, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import { nativeIdOf, type Outcome } from "@/lib/nativeEvents";
import type { DayEvent } from "@/lib/types";
import { isPlan } from "@/lib/weekPlan";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useNativeEvents } from "./useNativeEvents";
import { hhmm, nowMinutes } from "./TimeGrid";
import { useI18n } from "./I18n";
import { useDur } from "./useDur";
import Icon from "./Icon";

const EXTRAS = [15, 30, 60, 120];

/**
 * Today's plan blocks on Home, in time order: the one going on now (with the time left), the next ones, and those whose
 * time is up, which ask once how it went (done / took longer, and how much / didn't get to it). Nothing shows on a day
 * with no plan blocks. What is told here is what later teaches how long things really take.
 */
export default function TodayPlan({ onOpen }: { onOpen: (date: string) => void }) {
  const { t } = useI18n();
  const dur = useDur();
  const today = todayStr();
  const { events } = useEvents(today, addDays(today, 1));
  const own = useNativeEvents();
  const one = useGoals("week", mondayOf(today)).rows.find((g) => g.one && !g.done);
  const [now, setNow] = useState(() => nowMinutes(new Date()));
  useEffect(() => { const id = setInterval(() => setNow(nowMinutes(new Date())), 30_000); return () => clearInterval(id); }, []);
  const [asking, setAsking] = useState<{ id: string; over: boolean } | null>(null);
  const [told, setTold] = useState<Record<string, { outcome?: Outcome; extraMin?: number }>>({}); // shown at once, before the refetch lands

  const blocks = useMemo(() => (events ?? []).filter((e) => e.date === today && isPlan(e)).sort((a, b) => a.startMin - b.startMin), [events, today]);
  if (blocks.length === 0) return null;
  const total = blocks.reduce((n, e) => n + e.endMin - e.startMin, 0);

  const tell = async (e: DayEvent, outcome: Outcome | "", extraMin?: number) => {
    const id = nativeIdOf(e);
    if (id === null) return;
    setAsking(null);
    setTold((m) => ({ ...m, [e.id]: { outcome: outcome || undefined, extraMin } }));
    if (!(await own.update({ id, outcome, ...(outcome === "over" ? { extraMin } : {}) }))) setTold((m) => { const n = { ...m }; delete n[e.id]; return n; });
  };

  return (
    <section className="tp" aria-labelledby="tp-title">
      <div className="tp-head">
        <h4 id="tp-title">{t("tp.title")}<small className="num">{t("tp.sum", { n: blocks.length, d: dur(total) })}</small></h4>
        <button type="button" className="tp-open" onClick={() => onOpen(today)}>{t("tp.open")}<Icon name="right" size={12} /></button>
      </div>
      <ul>
        {blocks.map((e) => {
          const st = e.id in told ? told[e.id] : { outcome: e.outcome, extraMin: e.extraMin };
          const len = e.endMin - e.startMin;
          const live = !st.outcome && e.startMin <= now && now < e.endMin;
          const due = !st.outcome && now >= e.endMin;
          const isOne = !!one && one.text.trim().toLowerCase() === e.title.trim().toLowerCase();
          const ask = asking?.id === e.id ? asking : due ? { id: e.id, over: false } : null;
          const told2 = st.outcome === "done" ? t("tp.done") : st.outcome === "over" ? t("tp.overBy", { d: dur(st.extraMin ?? 0) }) : st.outcome === "missed" ? t("tp.missed") : null;
          return (
            <li key={e.id} className={`tp-row${live ? " now" : ""}${st.outcome === "done" || st.outcome === "over" ? " done" : ""}${st.outcome === "missed" ? " missed" : ""}`}>
              <span className="tp-t num">{live ? t("tp.now") : hhmm(e.startMin)}</span>
              <div className="tp-body">
                <b>{e.title || t("common.untitled")}</b>
                <small>
                  {live ? `${hhmm(e.startMin)} – ${hhmm(e.endMin)}` : dur(len)}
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
                {ask && (
                  <div className="tp-ask">
                    {due && <p className="tp-due">{t("tp.past")}</p>}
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
      </ul>
    </section>
  );
}
