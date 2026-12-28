"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, dow, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import type { GoalRow } from "@/lib/goals";
import type { DayEvent } from "@/lib/types";
import { groupWeekly, weekFill } from "@/lib/weekly";
import { ESTIMATES, freeMinutes, isPlan, nextBlock, plannedMinutes, slotChoices, DEFAULT_BLOCK } from "@/lib/weekPlan";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useTasksRange } from "./useTasksRange";
import { useNativeEvents } from "./useNativeEvents";
import { useI18n } from "./I18n";
import { useWide } from "./useWide";
import { useDur } from "./useDur";
import TimeGrid, { hhmm, nowMinutes } from "./TimeGrid";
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
  // with no most important thing yet, the list asks for one; changing it later goes through a row's ⋯ menu
  const choosing = !one && rest.length > 0;
  const [editing, setEditing] = useState<number | null>(null);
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
  const oneNeed = one ? one.minutes : 0;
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
      {!wide && <p className="pl-tip">{t("plan.roomTip")}</p>}
      {/* phones: the tray scrolls sideways, so the question sits here above it */}
      {!wide && choosing && <p className="pl-ask">{t("plan.ask")}</p>}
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
  // a weekly line is in once nothing of it is left to add (a time that clashes stays out and is noted when filling)
  const missing = (g: (typeof groups)[number]) => fill.add.filter((x) => g.rows.some((r) => r.dow === x.dow && r.startMin === x.startMin && r.title === x.title));

  // tap to put in: the item's "+" offers a few free times this week; drag onto the calendar still works
  const [placing, setPlacing] = useState<string | null>(null);
  const today = todayStr();
  const from = today > start ? today : start;
  const place = (key: string, title: string, len: number) => placing === key && (
    <PlaceSlots title={title} len={len} slots={slotChoices(all, len, from, from === today ? nowMinutes(new Date()) : 0, addDays(start, 6))}
      onCancel={() => setPlacing(null)}
      onPut={async (s, every) => {
        if (!(await own.create({ date: s.date, startMin: s.startMin, endMin: s.endMin, title, kind: "plan" }))) return false;
        week.addOnce(s.date, title);
        if (every) await weekly.sync(null, { title, ...s }, true);
        setPlacing(null);
        return true;
      }} />
  );
  const plus = (key: string, label: string) => (
    <button type="button" className="pl-plus" aria-expanded={placing === key} aria-label={t("plan.putAria", { t: label })} onClick={() => setPlacing(placing === key ? null : key)}>
      {t("plan.putBtn")}
    </button>
  );
  const putWeekly = async (g: (typeof groups)[number]) => {
    for (const x of missing(g)) {
      if (await own.create({ date: x.date, startMin: x.startMin, endMin: x.endMin, title: x.title, kind: "plan" })) week.addOnce(x.date, x.title);
    }
  };

  const goalStatus = (g: GoalRow) => {
    const p = plannedMinutes(all, g.text);
    const n = g.minutes;
    return g.minutes > 0 ? (p >= n ? t("plan.allSet") : t("plan.leftTime", { d: dur(n - p) })) : p > 0 ? t("plan.done", { d: dur(p) }) : "";
  };
  const item = (drag: TaskDrag | undefined, it: DragItem, body: React.ReactNode, cls = "") => (
    <div className={`pl-item${drag ? " draggable" : ""}${cls}`}
      onPointerDown={(ev) => {
        const at = ev.target as HTMLElement;
        if (!drag || at.closest("select, button, input, textarea, .pl-pop, .pl-menu, .pl-scrim")) return;
        if (ev.pointerType !== "mouse" && !at.closest(".pl-grip")) return; // by touch only the handle drags, so the row can still scroll
        drag.onPointerDown(ev, it);
      }}>
      {drag && <span className="pl-grip" aria-hidden="true" />}
      {body}
    </div>
  );
  const goalItem = (drag: TaskDrag | undefined, g: GoalRow, isOne: boolean) => {
    const status = goalStatus(g);
    const len = g.minutes > 0 ? nextBlock(g.minutes, plannedMinutes(all, g.text)) : DEFAULT_BLOCK;
    const full = g.minutes > 0 && plannedMinutes(all, g.text) >= g.minutes;
    return (
      <div key={g.id}>
        {item(drag, { text: g.text, minutes: len }, (
          <>
            {/* the title gets the row's width; how long it takes in all sits on the line under it */}
            <span className="pl-txt">
              {editing === g.id
                ? <GoalInput initial={g.text} label={t("goal.edit", { text: g.text })} saveOnBlur onSubmit={(v) => { setEditing(null); void goals.patch(g.id, { text: v }); }} onCancel={() => setEditing(null)} />
                : <b>{g.text}</b>}
              <span className="pl-sub">
                <EstPicker title={g.text} minutes={g.minutes} onPick={(m) => void goals.patch(g.id, { minutes: m })} />
                {status && <small>{status}</small>}
              </span>
            </span>
            {choosing && !isOne && <button type="button" className="pl-pick" onClick={() => void goals.patch(g.id, { one: true })}>{t("plan.pick")}</button>}
            {!(choosing && !isOne) && !full && plus(`g${g.id}`, g.text)}
            <RowMenu title={g.text} items={[
              { label: t("plan.rename"), run: () => setEditing(g.id) },
              ...(isOne ? [] : [{ label: t("plan.makeOne"), run: () => void goals.patch(g.id, { one: true }) }]),
              { label: t("common.delete"), danger: true, run: () => void goals.remove(g.id) },
            ]} />
          </>
        ), `${isOne ? " one" : ""}${full ? " set" : ""}`)}
        {place(`g${g.id}`, g.text, len)}
      </div>
    );
  };

  const tray = (drag: TaskDrag | undefined) => (
    <section className="pl-tray" aria-label={t("plan.tray")}>
      <div className="pl-tray-h"><h3>{t("plan.tray")}</h3></div>
      {wide && <p className="pl-tip">{t("plan.roomTip")}</p>}

      {one && (
        <div className="pl-g">
          <div className="pl-gh"><small className="pl-one-l">{t("tp.oneTag")}</small></div>
          {goalItem(drag, one, true)}
        </div>
      )}

      <div className="pl-g">
        <div className="pl-gh"><small>{t("plan.toPut")}</small>
          {fill.add.length > 0 && <button type="button" className="pl-link" disabled={filling} onClick={() => void fillWeek()}>{t("plan.weeklyFill", { w })}</button>}
        </div>
        {wide && choosing && <p className="pl-ask">{t("plan.ask")}</p>}
        {rest.map((g) => goalItem(drag, g, false))}
        {groups.map((g) => {
          const set = missing(g).length === 0;
          return <div key={g.key}>{item(drag, { text: g.title, minutes: g.endMin - g.startMin }, (
            <>
              <span className="pl-txt"><b>{g.title}</b><small className="num">{t("plan.kWeekly", { d: `${g.dows.map((d) => fmt.weekdayShort(d)).join(", ")} ${hhmm(g.startMin)}` })}</small></span>
              <button type="button" className="pl-x" aria-label={t("plan.weeklyStop", { t: g.title })} onClick={() => void weekly.remove(g.rows.map((r) => r.id))}><Icon name="close" size={14} /></button>
              {set ? <span className="pl-in">{t("plan.isIn")}</span>
                : <button type="button" className="pl-plus" aria-label={t("plan.putAria", { t: g.title })} onClick={() => void putWeekly(g)}>{t("plan.put")}</button>}
            </>
          ), set ? " set" : "")}</div>;
        })}
        {leftover.map((x) => {
          const p = plannedMinutes(all, x.text);
          const key = `l${x.key}`;
          return <div key={x.key}>{item(drag, { text: x.text, minutes: DEFAULT_BLOCK }, (
            <>
              <span className="pl-txt"><b>{x.text}</b><small>{p > 0 ? t("plan.done", { d: dur(p) }) : t("plan.kLeft")}</small></span>
              {p > 0 ? <span className="pl-in">{t("plan.isIn")}</span> : plus(key, x.text)}
            </>
          ), p > 0 ? " set" : "")}{place(key, x.text, DEFAULT_BLOCK)}</div>;
        })}
        {fillNote && <p className="pl-note" role="status">{fillNote}</p>}
        {goals.settled && weekly.ready && open.length === 0 && groups.length === 0 && leftover.length === 0 && draft === null && <p className="pl-empty">{t("plan.empty")}</p>}
        {draft !== null
          ? <GoalInput initial={draft} allowUnchanged label={t("goal.new")} placeholder={t("goal.placeholder")} returnFocus={addBtn} onSubmit={addGoal} onCancel={() => setDraft(null)} />
          : <button type="button" ref={addBtn} className="pl-add" onClick={() => setDraft("")}><Icon name="plus" size={14} />{t("goal.add")}</button>}
        <p className="pl-note">{t("plan.dragHint")}</p>
      </div>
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

/** The free times offered for one thing, a "every week" switch, and putting it in. */
function PlaceSlots({ title, len, slots, onPut, onCancel }: {
  title: string; len: number; slots: { date: string; startMin: number; endMin: number }[];
  onPut: (s: { date: string; startMin: number; endMin: number }, every: boolean) => Promise<boolean>; onCancel: () => void;
}) {
  const { t, fmt } = useI18n();
  const dur = useDur();
  const [pick, setPick] = useState(0);
  const [every, setEvery] = useState(false);
  const [busy, setBusy] = useState(false);
  const s = slots[pick] ?? null;
  return (
    <>
    <div className="pl-scrim" aria-hidden="true" onClick={onCancel} />
    <div className="pl-place" role="group" aria-label={t("plan.putAria", { t: title })}>
      <b className="pl-place-t">{title}</b>
      <p className="pl-place-h">{t("plan.slotLen", { d: dur(len) })}</p>
      {slots.length === 0 ? <p className="pl-empty">{t("plan.noSlot")}</p> : (
        <div className="pl-slots" role="radiogroup">
          {slots.map((x, i) => (
            <button key={`${x.date}${x.startMin}`} type="button" role="radio" aria-checked={i === pick} className={i === pick ? "on" : undefined} onClick={() => setPick(i)}>
              <i aria-hidden="true" /><span className="num">{fmt.weekdayShort(dow(x.date))} {hhmm(x.startMin)} – {hhmm(x.endMin)}</span>
              {i === 0 && <small>{t("plan.soonest")}</small>}
            </button>
          ))}
        </div>
      )}
      {s && (
        <label className="pl-every"><input type="checkbox" className="ac-check" checked={every} onChange={(e) => setEvery(e.target.checked)} />
          {t("plan.everyAt", { d: fmt.weekdayLong(dow(s.date)) })}</label>
      )}
      <div className="pl-place-b">
        <button type="button" className="pl-cancel" onClick={onCancel}>{t("common.cancel")}</button>
        {s && <button type="button" className="pl-put" disabled={busy} onClick={async () => { setBusy(true); await onPut(s, every); setBusy(false); }}>{t("plan.put")}</button>}
      </div>
    </div>
    </>
  );
}

/** Closes a small popup on a press outside it or Esc. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open, ref, close]);
}

/** A goal's expected time in all: a quiet link until set; pressing it opens the choices (a sheet on phones). */
function EstPicker({ title, minutes, onPick }: { title: string; minutes: number; onPick: (m: number) => void }) {
  const { t } = useI18n();
  const dur = useDur();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss(open, box, close);
  const pick = (m: number) => { setOpen(false); onPick(m); };
  return (
    <span className="pl-estp" ref={box}>
      <button type="button" className={minutes > 0 ? "pl-estb num" : "pl-estb none"} aria-haspopup="dialog" aria-expanded={open}
        aria-label={t("plan.estAria", { text: title })} onClick={() => setOpen(!open)}>
        {minutes > 0 ? t("plan.estTotal", { d: dur(minutes) }) : t("plan.est")}
      </button>
      {open && (
        <>
          <span className="pl-scrim" aria-hidden="true" onClick={close} />
          <span className="pl-pop" role="dialog" aria-label={t("plan.estAria", { text: title })}>
            <b className="pl-pop-t">{title}</b>
            <span className="pl-pop-h">{t("plan.estAsk")}</span>
            <span className="pl-pop-g">
              {ESTIMATES.map((m) => <button key={m} type="button" className={m === minutes ? "on" : undefined} aria-pressed={m === minutes} onClick={() => pick(m)}>{dur(m)}</button>)}
            </span>
            {minutes > 0 && <button type="button" className="pl-pop-x" onClick={() => pick(0)}>{t("plan.estNone")}</button>}
          </span>
        </>
      )}
    </span>
  );
}

/** A row's ⋯: a short menu of what can be done to it (a sheet on phones). */
function RowMenu({ title, items }: { title: string; items: { label: string; danger?: boolean; run: () => void }[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss(open, box, close);
  return (
    <span className="pl-menuw" ref={box}>
      <button type="button" className="pl-more" aria-haspopup="menu" aria-expanded={open} aria-label={t("plan.moreAria", { t: title })} onClick={() => setOpen(!open)}>
        <Icon name="more" size={18} />
      </button>
      {open && (
        <>
          <span className="pl-scrim" aria-hidden="true" onClick={close} />
          <span className="pl-menu" role="menu">
            <b className="pl-pop-t">{title}</b>
            {items.map((x) => <button key={x.label} type="button" role="menuitem" className={x.danger ? "danger" : undefined} onClick={() => { setOpen(false); x.run(); }}>{x.label}</button>)}
          </span>
        </>
      )}
    </span>
  );
}
