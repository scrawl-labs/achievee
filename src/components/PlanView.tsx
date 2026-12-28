"use client";
import { useMemo, useRef, useState } from "react";
import { addDays, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import type { GoalRow } from "@/lib/goals";
import type { DayEvent } from "@/lib/types";
import { groupWeekly, weekFill } from "@/lib/weekly";
import { ESTIMATES, freeMinutes, isPlan, nextBlock, paceFactor, plannedMinutes, withRoom, DEFAULT_BLOCK, type Pace } from "@/lib/weekPlan";
import { useApi } from "./useApi";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useTasksRange } from "./useTasksRange";
import { useNativeEvents } from "./useNativeEvents";
import { useI18n } from "./I18n";
import { useWide } from "./useWide";
import { useDur } from "./useDur";
import TimeGrid, { hhmm } from "./TimeGrid";
import { useWeekly } from "./useWeekly";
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
  const week = useTasksRange(start, addDays(start, 6));
  // how long things really took lately: goals and to-dos land with that much room
  const { data: pace } = useApi<Pace>(`/api/native-events?pace&from=${addDays(todayStr(), -28)}`);
  const room = paceFactor(pace);
  const need = (minutes: number) => withRoom(minutes, room);
  const weekly = useWeekly();
  const { fmt } = useI18n();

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
  const dur = useDur();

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
  const oneNeed = one ? need(one.minutes) : 0;
  const oneLine = !one ? null
    : one.minutes > 0 && oneDone >= oneNeed ? t("plan.oneAll", { d: dur(oneNeed) })
    : one.minutes > 0 ? t("plan.oneSome", { d: dur(oneNeed), p: dur(oneDone) })
    : oneDone > 0 ? t("plan.oneOnly", { p: dur(oneDone) }) : null;

  const summary = (
    <div className="pl-sum">
      <h2>{t("plan.head", { w })}</h2>
      <span>{t("plan.plannedL")} <b className="num">{dur(planned)}</b></span>
      <span title={t("plan.windowNote")}>{t("plan.freeL")} <b className="num">{dur(free)}</b></span>
      {oneLine && <span className="pl-sum-one">{oneLine}</span>}
    </div>
  );

  // every week: the templates as lines ("운동, 월 수 금 07:00 – 08:00"), and putting the missing ones into this week at once
  const groups = groupWeekly(weekly.rows);
  const fill = weekFill(weekly.rows, all, start, isPlan);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [filling, setFilling] = useState(false);
  const fillWeek = async () => {
    setFilling(true);
    let n = 0;
    for (const x of fill.add) {
      if (await own.create({ date: x.date, startMin: x.startMin, endMin: x.endMin, title: x.title, kind: "plan" })) { n++; week.addOnce(x.date, x.title); }
    }
    setFilling(false);
    setFillNote([t("plan.weeklyAdded", { n }), fill.clash.length ? t("plan.weeklyClash", { n: fill.clash.length }) : ""].filter(Boolean).join(". "));
  };
  const placed = (g: (typeof groups)[number]) => g.rows.every((r) => !fill.add.some((x) => x.dow === r.dow && x.startMin === r.startMin && x.title === r.title) && !fill.clash.some((x) => x.dow === r.dow && x.startMin === r.startMin && x.title === r.title));

  const goalStatus = (g: GoalRow) => {
    const p = plannedMinutes(all, g.text);
    const n = need(g.minutes);
    return g.minutes > 0 ? (p >= n ? t("plan.allSet") : t(n > g.minutes ? "plan.leftRoom" : "plan.leftTime", { d: dur(n - p) })) : p > 0 ? t("plan.done", { d: dur(p) }) : "";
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
        {item(drag, { text: g.text, minutes: g.minutes > 0 ? nextBlock(need(g.minutes), plannedMinutes(all, g.text)) : need(DEFAULT_BLOCK) }, (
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
      <div className="pl-tray-h"><h3>{t("plan.tray")}</h3><p>{room === null ? t("plan.traySub") : room > 1 ? t("plan.paceOver", { r: room }) : t("plan.paceOk")}</p></div>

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

      <div className="pl-g">
        <div className="pl-gh"><small>{t("plan.weekly")}</small>
          {fill.add.length > 0 && <button type="button" className="pl-link" disabled={filling} onClick={() => void fillWeek()}>{t("plan.weeklyFill", { w })}</button>}
        </div>
        {weekly.ready && groups.length === 0 && <p className="pl-empty">{t("plan.weeklyEmpty")}</p>}
        {groups.map((g) => <div key={g.key}>{item(drag, { text: g.title, minutes: g.endMin - g.startMin }, (
          <>
            <span className="pl-txt"><b>{g.title}</b><small className="num">{g.dows.map((d) => fmt.weekdayShort(d)).join(", ")} {hhmm(g.startMin)} – {hhmm(g.endMin)}</small></span>
            <button type="button" className="pl-x" aria-label={t("plan.weeklyStop", { t: g.title })} onClick={() => void weekly.remove(g.rows.map((r) => r.id))}><Icon name="close" size={14} /></button>
          </>
        ), placed(g) ? " set" : "")}</div>)}
        {fillNote && <p className="pl-note" role="status">{fillNote}</p>}
        {!fillNote && groups.length > 0 && fill.add.length === 0 && fill.clash.length === 0 && <p className="pl-note">{t("plan.weeklyAll")}</p>}
      </div>

      {leftover.length > 0 && (
        <div className="pl-g">
          <div className="pl-gh"><small>{t("plan.left")}</small></div>
          {leftover.map((x) => {
            const p = plannedMinutes(all, x.text);
            return <div key={x.key}>{item(drag, { text: x.text, minutes: need(DEFAULT_BLOCK) }, (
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
        onCreate={own.create} onRename={own.rename} newKind="plan" onPlanDrawn={week.addOnce} weekly={weekly} onRemove={own.remove}
        onMove={(id, to) => own.update({ id, ...to })} />
  );
}
