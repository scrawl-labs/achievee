"use client";
import { useMemo, useRef, useState } from "react";
import { addDays, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import type { GoalRow } from "@/lib/goals";
import type { DayEvent } from "@/lib/types";
import { ESTIMATES, freeMinutes, hm, nextBlock, plannedMinutes, DEFAULT_BLOCK } from "@/lib/weekPlan";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useTasksRange } from "./useTasksRange";
import { useNativeEvents } from "./useNativeEvents";
import { useI18n } from "./I18n";
import { useWide } from "./useWide";
import TimeGrid from "./TimeGrid";
import GoalInput from "./GoalInput";
import Icon from "./Icon";
import type { DragItem, TaskDrag } from "./TaskChip";

const NO_EVENTS: DayEvent[] = [];

/**
 * Planning a week (the schedule's "plan next week"): the week's goals and last week's unfinished to-dos on one side,
 * the week's calendar on the other. Dragging one onto a free slot makes a plan block; a goal with an estimate goes in
 * as sittings of up to two hours until the estimate is covered. Each day's head shows its free and planned time.
 */
export default function PlanView({ date, onPickDay }: { date: string; onPickDay: (d: string) => void }) {
  const { t } = useI18n();
  const wide = useWide();
  const start = mondayOf(date);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const { events, error } = useEvents(start, addDays(start, 7));
  const own = useNativeEvents();
  const goals = useGoals("week", start);
  const before = useTasksRange(addDays(start, -7), addDays(start, -1));

  const all = events ?? NO_EVENTS;
  const byDay = useMemo(() => {
    const m: Record<string, DayEvent[]> = Object.fromEntries(days.map((d) => [d, []]));
    for (const e of all) m[e.date]?.push(e);
    return m;
  }, [all, days]);
  const planned = plannedMinutes(all);
  const free = days.reduce((n, d) => n + freeMinutes(byDay[d]), 0);

  const thisWeek = mondayOf(todayStr());
  const w = t(start === addDays(thisWeek, 7) ? "plan.wk.next" : start === thisWeek ? "plan.wk.this" : "plan.wk.other");
  const dur = (m: number) => { const x = hm(m); return x.h && x.m ? t("foc.dur", { h: x.h, m: x.m }) : x.h ? t("plan.dur.h", { h: x.h }) : t("foc.min", { m: x.m }); };

  const open = goals.rows.filter((g) => !g.done);
  const one = open.find((g) => g.one) ?? null;
  const rest = open.filter((g) => g !== one);
  const [picking, setPicking] = useState(false);
  const choosing = (picking || !one) && rest.length > 0;
  const [draft, setDraft] = useState<string | null>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const addGoal = async (text: string) => { setDraft(null); if (!(await goals.add(text))) setDraft(text); };

  // last week's unfinished to-dos, each once (the same text on several days is one thing to plan)
  const leftover = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(before.byDate).flat().filter((x) => {
      const k = x.text.trim().toLowerCase();
      if (x.done || !k || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 8);
  }, [before.byDate]);

  const oneDone = one ? plannedMinutes(all, one.text) : 0;
  const oneLine = !one ? null
    : one.minutes > 0 && oneDone >= one.minutes ? t("plan.oneAll", { d: dur(one.minutes) })
    : one.minutes > 0 ? t("plan.oneSome", { d: dur(one.minutes), p: dur(oneDone) })
    : oneDone > 0 ? t("plan.oneOnly", { p: dur(oneDone) }) : null;

  const summary = (
    <div className="pl-sum">
      <h2>{t("plan.head", { w })}</h2>
      <span>{t("plan.plannedL")} <b className="num">{dur(planned)}</b></span>
      <span title={t("plan.windowNote")}>{t("plan.freeL")} <b className="num">{dur(free)}</b></span>
      {oneLine && <span className="pl-sum-one">{oneLine}</span>}
    </div>
  );

  const goalStatus = (g: GoalRow) => {
    const p = plannedMinutes(all, g.text);
    return g.minutes > 0 ? (p >= g.minutes ? t("plan.allSet") : t("plan.leftTime", { d: dur(g.minutes - p) })) : p > 0 ? t("plan.done", { d: dur(p) }) : "";
  };
  const item = (drag: TaskDrag | undefined, it: DragItem, body: React.ReactNode, cls = "") => (
    <div className={`pl-item${drag ? " draggable" : ""}${cls}`}
      onPointerDown={(ev) => {
        const at = ev.target as HTMLElement;
        if (!drag || at.closest("select, button")) return;
        if (ev.pointerType !== "mouse" && !at.closest(".pl-grip")) return; // by touch only the handle drags, so the row can still scroll
        drag.onPointerDown(ev, it);
      }}>
      {drag && <span className="pl-grip" aria-hidden="true" />}
      {body}
    </div>
  );
  const goalItem = (drag: TaskDrag | undefined, g: GoalRow, isOne: boolean) => {
    const status = goalStatus(g);
    return (
      <div key={g.id}>
        {item(drag, { text: g.text, minutes: nextBlock(g.minutes, plannedMinutes(all, g.text)) }, (
          <>
            <span className="pl-txt"><b>{g.text}</b>{status && <small>{status}</small>}</span>
            {choosing && !isOne
              ? <button type="button" className="pl-pick" onClick={() => { void goals.patch(g.id, { one: true }); setPicking(false); }}>{t("plan.pick")}</button>
              : (
                <select className={g.minutes > 0 ? "pl-est num" : "pl-est none"} aria-label={t("plan.estAria", { text: g.text })} value={g.minutes}
                  onChange={(e) => void goals.patch(g.id, { minutes: Number(e.target.value) })}>
                  <option value={0}>{t("plan.est")}</option>
                  {ESTIMATES.map((m) => <option key={m} value={m}>{dur(m)}</option>)}
                  {g.minutes > 0 && !ESTIMATES.includes(g.minutes as (typeof ESTIMATES)[number]) && <option value={g.minutes}>{dur(g.minutes)}</option>}
                </select>
              )}
          </>
        ), isOne ? " one" : "")}
      </div>
    );
  };

  const tray = (drag: TaskDrag | undefined) => (
    <section className="pl-tray" aria-label={t("plan.tray")}>
      <div className="pl-tray-h"><h3>{t("plan.tray")}</h3><p>{t("plan.traySub")}</p></div>

      {one && (
        <div className="pl-g">
          <div className="pl-gh"><small className="pl-one-l">{t("plan.oneOf", { w })}</small>
            {rest.length > 0 && <button type="button" className="pl-link" aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? t("common.cancel") : t("plan.change")}</button>}
          </div>
          {goalItem(drag, one, true)}
        </div>
      )}

      <div className="pl-g">
        <div className="pl-gh"><small>{t("plan.goalsOf", { w })}</small></div>
        {choosing && <p className="pl-ask">{t("plan.ask")}</p>}
        {rest.map((g) => goalItem(drag, g, false))}
        {goals.settled && open.length === 0 && draft === null && <p className="pl-empty">{t("plan.empty")}</p>}
        {draft !== null
          ? <GoalInput initial={draft} allowUnchanged label={t("goal.new")} placeholder={t("goal.placeholder")} returnFocus={addBtn} onSubmit={addGoal} onCancel={() => setDraft(null)} />
          : <button type="button" ref={addBtn} className="pl-add" onClick={() => setDraft("")}><Icon name="plus" size={14} />{t("goal.add")}</button>}
      </div>

      {leftover.length > 0 && (
        <div className="pl-g">
          <div className="pl-gh"><small>{t("plan.left")}</small></div>
          {leftover.map((x) => {
            const p = plannedMinutes(all, x.text);
            return <div key={x.key}>{item(drag, { text: x.text, minutes: DEFAULT_BLOCK }, (
              <span className="pl-txt"><b>{x.text}</b>{p > 0 && <small>{t("plan.done", { d: dur(p) })}</small>}</span>
            ), p > 0 ? " set" : "")}</div>;
          })}
        </div>
      )}
    </section>
  );

  const note = (d: string) => {
    const p = plannedMinutes(byDay[d]);
    return (
      <span className="pl-day">
        <small>{t("plan.freeDay", { d: dur(freeMinutes(byDay[d])) })}</small>
        {p > 0 && <small className="pl-day-p">{t("plan.planDay", { d: dur(p) })}</small>}
      </span>
    );
  };

  return (
      <TimeGrid days={days} events={events} error={error} onPickDay={onPickDay} taskRow="none"
        header={wide ? summary : (drag) => <>{summary}{tray(drag)}</>}
        aside={wide ? tray : undefined} asideFirst dayNote={wide ? note : undefined}
        emphasize={one ? (e) => e.title.trim().toLowerCase() === one.text.trim().toLowerCase() : undefined}
        onCreate={own.create} onRename={own.rename} newKind="plan" onRemove={own.remove}
        onMove={(id, to) => own.update({ id, ...to })} />
  );
}
