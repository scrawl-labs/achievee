"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, dow, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import type { GoalRow } from "@/lib/goals";
import type { DayEvent } from "@/lib/types";
import { groupWeekly, weekFill } from "@/lib/weekly";
import { isPlan, plannedMinutes, sameTitle, slotChoices, DEFAULT_BLOCK } from "@/lib/weekPlan";
import { useEvents } from "./useEvents";
import { useGoals } from "./useGoals";
import { useGoalChecks } from "./useGoalChecks";
import { useTasksRange } from "./useTasksRange";
import { useNativeEvents } from "./useNativeEvents";
import { useI18n } from "./I18n";
import { useWide } from "./useWide";
import { useDur } from "./useDur";
import TimeGrid, { hhmm, nowMinutes } from "./TimeGrid";
import { useWeekly } from "./useWeekly";
import GoalInput from "./GoalInput";
import KeepDots from "./KeepDots";
import Icon from "./Icon";
import type { DragItem, TaskDrag } from "./TaskChip";

const NO_EVENTS: DayEvent[] = [];
/** How long one "set time" can be: a short sitting, an hour, or a long one. */
const LENS = [30, 60, 120] as const;
type Slot = { date: string; startMin: number; endMin: number };

/**
 * Planning a week. Only a few big things get time on the calendar ("this week's to-dos", up to about three, the most
 * important on top); things kept up day by day get no time, just the days they were done ticked; last week's
 * unfinished to-dos can go to a day's to-dos. Nothing asks to fill the week: what is left free is time to rest.
 * Dragging any of them onto the calendar still makes a plan block.
 */
export default function PlanView({ date, onPickDay }: { date: string; onPickDay: (d: string) => void }) {
  const { t, fmt } = useI18n();
  const wide = useWide();
  const start = mondayOf(date);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const { events, error } = useEvents(start, addDays(start, 7));
  const own = useNativeEvents();
  const goals = useGoals("week", start);
  const checks = useGoalChecks(start, addDays(start, 6));
  const before = useTasksRange(addDays(start, -7), addDays(start, -1));
  const week = useTasksRange(start, addDays(start, 6));
  const weekly = useWeekly();
  const dur = useDur();

  const all = events ?? NO_EVENTS;
  const planned = plannedMinutes(all);
  const today = todayStr();
  const thisWeek = mondayOf(today);
  const w = t(start === addDays(thisWeek, 7) ? "plan.wk.next" : start === thisWeek ? "plan.wk.this" : "plan.wk.other");

  const doing = goals.rows.filter((g) => !g.done && g.kind !== "keep");
  const keeping = goals.rows.filter((g) => g.kind === "keep");
  const one = doing.find((g) => g.one) ?? null;
  const rest = doing.filter((g) => g !== one);
  // with no most important thing yet, the list asks for one; changing it later goes through a row's ⋯ menu
  const choosing = !one && rest.length > 0;
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const addGoal = async (text: string) => { setDraft(null); if (!(await goals.add(text))) setDraft(text); };

  // last week's unfinished to-dos, each once (the same text on several days is one thing)
  const leftover = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(before.byDate).flat().filter((x) => {
      const k = x.text.trim().toLowerCase();
      if (x.done || !k || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 8);
  }, [before.byDate]);
  /** The first day of this week whose to-dos already hold this text. */
  const inWeek = (text: string) => days.find((d) => (week.byDate[d] ?? []).some((x) => sameTitle(x.text, text))) ?? null;

  const summary = (
    <div className="pl-sum">
      <h2>{t("plan.head", { w })}</h2>
      <span>{t("plan.doHead")} <b className="num">{t("plan.count", { n: doing.length })}</b></span>
      <span>{t("plan.plannedL")} <b className="num">{dur(planned)}</b></span>
      {!wide && <p className="pl-tip">{t("plan.roomTip")}</p>}
    </div>
  );

  // every week: the templates as lines, and putting the missing ones into this week at once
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
  type Group = (typeof groups)[number];
  // a weekly line is in once nothing of it is left to add (a time that clashes stays out and is noted when filling)
  const missing = (g: Group) => fill.add.filter((x) => g.rows.some((r) => r.dow === x.dow && r.startMin === x.startMin && r.title === x.title));
  const putWeekly = async (g: Group) => {
    for (const x of missing(g)) {
      if (await own.create({ date: x.date, startMin: x.startMin, endMin: x.endMin, title: x.title, kind: "plan" })) week.addOnce(x.date, x.title);
    }
  };
  const weeklyOf = (title: string) => groups.find((g) => sameTitle(g.title, title)) ?? null;
  const weeklyText = (g: Group) => t("plan.kWeekly", { d: `${g.dows.map((d) => fmt.weekdayShort(d)).join(", ")} ${hhmm(g.startMin)} – ${hhmm(g.endMin)}` });

  /** The times set for a title this week, same hours together: "화, 목 19:00 – 21:00, 금 20:00 – 21:00". */
  const booked = (title: string) => {
    const byTime = new Map<string, { s: number; e: number; d: string[] }>();
    for (const e of all.filter((x) => isPlan(x) && sameTitle(x.title, title)).sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 0) - (b.startMin ?? 0))) {
      const k = `${e.startMin}-${e.endMin}`;
      const g = byTime.get(k) ?? { s: e.startMin ?? 0, e: e.endMin ?? 0, d: [] };
      g.d.push(fmt.weekdayShort(dow(e.date)));
      byTime.set(k, g);
    }
    return [...byTime.values()].map((g) => `${g.d.join(", ")} ${hhmm(g.s)} – ${hhmm(g.e)}`).join(", ");
  };

  // tap to set a time: a length, then a few free times this week; drag onto the calendar still works
  const [placing, setPlacing] = useState<string | null>(null);
  const from = today > start ? today : start;
  const place = (key: string, title: string) => placing === key && (
    <PlaceSlots title={title} slotsFor={(len) => slotChoices(all, len, from, from === today ? nowMinutes(new Date()) : 0, addDays(start, 6))}
      onCancel={() => setPlacing(null)}
      onPut={async (s, every) => {
        if (!(await own.create({ date: s.date, startMin: s.startMin, endMin: s.endMin, title, kind: "plan" }))) return false;
        week.addOnce(s.date, title);
        if (every) await weekly.sync(null, { title, ...s }, true);
        setPlacing(null);
        return true;
      }} />
  );
  const setBtn = (key: string, label: string, more: boolean) => (
    <button type="button" className="pl-plus" aria-expanded={placing === key} aria-label={t("plan.putAria", { t: label })} onClick={() => setPlacing(placing === key ? null : key)}>
      {t(more ? "plan.putMore" : "plan.putBtn")}
    </button>
  );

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
  const title = (g: GoalRow) => editing === g.id
    ? <GoalInput initial={g.text} label={t("goal.edit", { text: g.text })} saveOnBlur onSubmit={(v) => { setEditing(null); void goals.patch(g.id, { text: v }); }} onCancel={() => setEditing(null)} />
    : <b>{g.text}</b>;

  const doItem = (drag: TaskDrag | undefined, g: GoalRow, isOne: boolean) => {
    const wk = weeklyOf(g.text);
    const times = booked(g.text);
    const sub = wk ? weeklyText(wk) : times || t("plan.notYet");
    const key = `g${g.id}`;
    return (
      <div key={g.id}>
        {item(drag, { text: g.text, minutes: DEFAULT_BLOCK }, (
          <>
            <span className="pl-txt">{title(g)}<small className={times || wk ? "num on" : undefined}>{sub}</small></span>
            {choosing && !isOne ? <button type="button" className="pl-pick" onClick={() => void goals.patch(g.id, { one: true })}>{t("plan.pick")}</button>
              : wk && missing(wk).length > 0 ? <button type="button" className="pl-plus" aria-label={t("plan.putAria", { t: g.text })} onClick={() => void putWeekly(wk)}>{t("plan.put")}</button>
              : setBtn(key, g.text, !!times)}
            <RowMenu title={g.text} items={[
              { label: t("plan.rename"), run: () => setEditing(g.id) },
              ...(isOne ? [] : [{ label: t("plan.makeOne"), run: () => void goals.patch(g.id, { one: true }) }]),
              { label: t("plan.toKeep"), run: () => void goals.patch(g.id, { kind: "keep", one: false }) },
              ...(wk ? [{ label: t("plan.stopWeekly"), run: () => void weekly.remove(wk.rows.map((r) => r.id)) }] : []),
              { label: t("common.delete"), danger: true, run: () => void goals.remove(g.id) },
            ]} />
          </>
        ), isOne ? " one" : "")}
        {place(key, g.text)}
      </div>
    );
  };

  const keepItem = (g: GoalRow) => {
    const n = checks.count(g.id, days);
    return (
      <div key={g.id}>
        <div className="pl-item keep">
          <span className="pl-txt">{title(g)}
            <KeepDots title={g.text} days={days} today={today} has={(d) => checks.has(g.id, d)} onTick={(d) => void checks.toggle(g.id, d)} />
            {n > 0 && <small>{t("plan.keepDays", { n })}</small>}
          </span>
          <RowMenu title={g.text} items={[
            { label: t("plan.rename"), run: () => setEditing(g.id) },
            { label: t("plan.toDo"), run: () => void goals.patch(g.id, { kind: "do" }) },
            { label: t("common.delete"), danger: true, run: () => void goals.remove(g.id) },
          ]} />
        </div>
      </div>
    );
  };

  const shownGroups = groups.filter((g) => !doing.some((x) => sameTitle(x.text, g.title)));
  const tray = (drag: TaskDrag | undefined) => (
    <section className="pl-tray" aria-label={t("plan.tray")}>
      {wide && <p className="pl-tip">{t("plan.roomTip")}</p>}

      <div className="pl-g">
        <div className="pl-gh"><small className="pl-one-l">{t("plan.doHead")}</small><span>{t("plan.doHint")}</span></div>
        {choosing && <p className="pl-ask">{t("plan.ask")}</p>}
        {one && doItem(drag, one, true)}
        {rest.map((g) => doItem(drag, g, false))}
        {shownGroups.map((g) => {
          const set = missing(g).length === 0;
          return <div key={g.key}>{item(drag, { text: g.title, minutes: g.endMin - g.startMin }, (
            <>
              <span className="pl-txt"><b>{g.title}</b><small className="num on">{weeklyText(g)}</small></span>
              {set ? <span className="pl-in">{t("plan.isIn")}</span>
                : <button type="button" className="pl-plus" aria-label={t("plan.putAria", { t: g.title })} onClick={() => void putWeekly(g)}>{t("plan.put")}</button>}
              <RowMenu title={g.title} items={[{ label: t("plan.stopWeekly"), danger: true, run: () => void weekly.remove(g.rows.map((r) => r.id)) }]} />
            </>
          ))}</div>;
        })}
        {fill.add.length > 1 && <button type="button" className="pl-link" disabled={filling} onClick={() => void fillWeek()}>{t("plan.weeklyFill", { w })}</button>}
        {fillNote && <p className="pl-note" role="status">{fillNote}</p>}
        {goals.settled && weekly.ready && doing.length === 0 && shownGroups.length === 0 && draft === null && <p className="pl-empty">{t("plan.empty")}</p>}
        {draft !== null
          ? <GoalInput initial={draft} allowUnchanged label={t("goal.new")} placeholder={t("goal.placeholder")} returnFocus={addBtn} onSubmit={addGoal} onCancel={() => setDraft(null)} />
          : <button type="button" ref={addBtn} className="pl-add" onClick={() => setDraft("")}><Icon name="plus" size={14} />{t("goal.add")}</button>}
      </div>

      {keeping.length > 0 && (
        <div className="pl-g">
          <div className="pl-gh"><small>{t("plan.keepHead")}</small><span>{t("plan.keepHint")}</span></div>
          {keeping.map(keepItem)}
        </div>
      )}

      {leftover.length > 0 && (
        <div className="pl-g pl-left">
          <div className="pl-gh"><small>{t("plan.kLeft")}</small><span>{t("plan.leftHint")}</span></div>
          <ul>
            {leftover.map((x) => {
              const at = inWeek(x.text);
              return (
                <li key={x.key}>
                  {item(drag, { text: x.text, minutes: DEFAULT_BLOCK }, (
                    <>
                      {x.source === "own"
                        ? <input type="checkbox" className="pl-done" aria-label={x.text} checked={false} onChange={() => before.toggle(x.id, true)} />
                        : <span className="pl-done" aria-hidden="true" />}
                      <span className="pl-txt"><b>{x.text}</b></span>
                      {at ? <span className="pl-in">{t("plan.inTodo", { d: fmt.weekdayShort(dow(at)) })}</span>
                        : <DayPick title={x.text} days={days} today={today} onPick={(d) => void week.add(d, x.text)} />}
                    </>
                  ))}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {wide && <p className="pl-note">{t("plan.dragHint")}</p>}
    </section>
  );

  return (
      <TimeGrid days={days} events={events} error={error} onPickDay={onPickDay} taskRow="none"
        header={wide ? summary : (drag) => <>{summary}{tray(drag)}</>}
        aside={wide ? tray : undefined} asideFirst
        emphasize={one ? (e) => sameTitle(e.title, one.text) : undefined}
        onCreate={own.create} onRename={own.rename} newKind="plan" onPlanDrawn={week.addOnce} weekly={weekly} onRemove={own.remove}
        onMove={(id, to) => own.update({ id, ...to })} />
  );
}

/** A length, the free times offered for it, an "every week" switch, and setting it. */
function PlaceSlots({ title, slotsFor, onPut, onCancel }: {
  title: string; slotsFor: (len: number) => Slot[];
  onPut: (s: Slot, every: boolean) => Promise<boolean>; onCancel: () => void;
}) {
  const { t, fmt } = useI18n();
  const dur = useDur();
  const [len, setLen] = useState<number>(DEFAULT_BLOCK);
  const [pick, setPick] = useState(0);
  const [every, setEvery] = useState(false);
  const [busy, setBusy] = useState(false);
  const slots = slotsFor(len);
  const s = slots[pick] ?? null;
  return (
    <>
    <div className="pl-scrim" aria-hidden="true" onClick={onCancel} />
    <div className="pl-place" role="group" aria-label={t("plan.putAria", { t: title })}>
      <b className="pl-place-t">{title}</b>
      <p className="pl-place-h">{t("plan.lenAsk")}</p>
      <div className="pl-lens" role="radiogroup" aria-label={t("plan.lenAsk")}>
        {LENS.map((m) => <button key={m} type="button" role="radio" aria-checked={m === len} className={m === len ? "on" : undefined} onClick={() => { setLen(m); setPick(0); }}>{dur(m)}</button>)}
      </div>
      <p className="pl-place-h2">{t("plan.freeTimes")}</p>
      {slots.length === 0 ? <p className="pl-empty">{t("plan.noSlot")}</p> : (
        <div className="pl-slots" role="radiogroup" aria-label={t("plan.freeTimes")}>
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
        {s && <button type="button" className="pl-put" disabled={busy} onClick={async () => { setBusy(true); await onPut(s, every); setBusy(false); }}>{t("plan.book")}</button>}
      </div>
    </div>
    </>
  );
}

/** "Add to to-dos": pick which day of the week it goes to. */
function DayPick({ title, days, today, onPick }: { title: string; days: readonly string[]; today: string; onPick: (d: string) => void }) {
  const { t, fmt } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss(open, box, close);
  return (
    <span className="pl-menuw" ref={box}>
      <button type="button" className="pl-totodo" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{t("plan.toTodo")}</button>
      {open && (
        <>
          <span className="pl-scrim" aria-hidden="true" onClick={close} />
          <span className="pl-pop pl-days" role="dialog" aria-label={t("plan.toTodoAsk")}>
            <b className="pl-pop-t">{title}</b>
            <span className="pl-pop-h">{t("plan.toTodoAsk")}</span>
            <span className="pl-pop-g">
              {days.map((d) => <button key={d} type="button" disabled={d < today} onClick={() => { setOpen(false); onPick(d); }}>{fmt.weekdayShort(dow(d))}</button>)}
            </span>
          </span>
        </>
      )}
    </span>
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
