"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DayEvent } from "@/lib/types";
import { dow } from "@/lib/dates";
import { browserTz, todayStr } from "@/lib/clientTime";
import { allDayMove, nativeIdOf, type EventKind, type NativeEventCreate, type NativeMove } from "@/lib/nativeEvents";
import { eventSource } from "@/lib/calendarSources";
import { cellOfY, columnAt, moveRange, resizeEnd, selectionRange, slotOfLength, DEFAULT_MINUTES } from "@/lib/slotSelect";
import type { TaskEntry } from "@/lib/taskList";
import { useI18n } from "./I18n";
import AllDayRow from "./AllDayRow";
import EventComposer from "./EventComposer";
import type { Weekly } from "./useWeekly";
import type { DragItem, TaskDrag } from "./TaskChip";

const HINT_KEY = "ach.gridHint";

const H = 60; // px per hour
export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Column-pack overlapping events: each overlapping cluster shares one column count. */
function layout(events: DayEvent[]) {
  const res: { e: DayEvent; col: number; cols: number }[] = [];
  let cluster: { e: DayEvent; col: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    cluster.forEach((c) => res.push({ ...c, cols }));
    cluster = [];
  };
  for (const e of events) {
    if (cluster.length && e.startMin >= clusterEnd) { flush(); clusterEnd = -1; }
    const used = cluster.filter((c) => c.e.endMin > e.startMin).map((c) => c.col);
    let col = 0;
    while (used.includes(col)) col++;
    cluster.push({ e, col });
    clusterEnd = Math.max(clusterEnd, e.endMin);
  }
  flush();
  return res;
}

export function nowMinutes(now: Date) {
  const f = (o: Intl.DateTimeFormatOptions) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: browserTz(), hourCycle: "h23", ...o }).format(now));
  return f({ hour: "2-digit" }) * 60 + f({ minute: "2-digit" });
}

/** Hour-grid for one or more days (day view = 1 column, week view = 7). */
const NO_TASKS: Record<string, TaskEntry[]> = {};

type Pick = { date: string; start: number; end: number };

/** An own event being dragged (move) or stretched (resize). `cur` is where it would land if released now. */
type Gesture = { id: number; kind: "move" | "resize"; x0: number; y0: number; moved: boolean; orig: Pick; cur: Pick };
const SAME = (a: Pick, b: Pick) => a.date === b.date && a.start === b.start && a.end === b.end;

/**
 * Tasks (no time of their own) ride in the all-day strip; `badge` shows the "Google" pill there (wide columns only).
 * With `onCreate`, dragging over empty time (or clicking it, for an hour) makes an own event; own events open a small editor,
 * Google events stay read-only links. Tasks in the strip can be dragged onto a time slot to make an event from their title, and `onAddTask` adds a to-do from the strip. Own events can also be dragged to another time or day and stretched from their bottom edge (`onMove`).
 */
export default function TimeGrid({ days, events, error, onPickDay, header, aside, asideFirst = false, dayNote, emphasize, taskRow = "stack", tasks = NO_TASKS, onToggleTask, badge = false, onCreate, onRename, onRemove, newKind = "plan", onMove, onAddTask, onPlanDrawn, weekly }: {
  days: string[]; events: DayEvent[] | null; error?: boolean; onPickDay?: (d: string) => void;
  /** Drawn at the top of the box, above everything (the day view's week strip); as a function it gets the drag handle, like `aside`. */
  header?: React.ReactNode | ((drag: TaskDrag | undefined) => React.ReactNode);
  /** A panel right of the grid (the wide day view's month and to-dos); it gets the drag handle so its to-dos can be dropped on the grid. */
  aside?: (drag: TaskDrag | undefined) => React.ReactNode;
  /** Put `aside` left of the grid (the week plan's list of things to plan). */
  asideFirst?: boolean;
  /** A line under each day's name in the week head (the week plan's free and planned time). */
  dayNote?: (date: string) => React.ReactNode;
  /** Own plan blocks drawn stronger (the week plan's "one thing"). */
  emphasize?: (e: DayEvent) => boolean;
  /** Where the day's to-dos go: stacked in the all-day strip, as one scrolling row of chips (phones), or not here at all (they are in `aside`). */
  taskRow?: "stack" | "chips" | "none";
  tasks?: Record<string, TaskEntry[]>; onToggleTask?: (id: number, done: boolean) => void; badge?: boolean;
  /** After a plan block is drawn (not dropped from a to-do): lets the page keep a to-do for it. */
  onPlanDrawn?: (date: string, title: string) => void;
  /** Plan blocks can be set to come back every week (the editor offers it). */
  weekly?: Weekly;
  onCreate?: (e: NativeEventCreate) => Promise<boolean>; onRename?: (id: number, title: string, kind?: EventKind, sameTitle?: boolean) => Promise<boolean>;
  /** Kind of a new own event made by clicking or dragging an empty slot (dropping a to-do always makes a plan). */
  newKind?: EventKind; onRemove?: (id: number) => Promise<boolean>;
  /** Moves an own event; `endDate` and `allDay` come from the composer (all day over one or more days, or back to timed). */
  onMove?: (id: number, to: NativeMove) => Promise<boolean>;
  onAddTask?: (date: string, text: string) => Promise<boolean>;
}) {
  const { t, fmt } = useI18n();
  const [now, setNow] = useState(() => new Date());
  // how to make an event, until the person says they got it or makes their first one (kept on this device)
  const [hint, setHint] = useState(false);
  useEffect(() => { try { setHint(window.localStorage.getItem(HINT_KEY) !== "1"); } catch { setHint(true); } }, []);
  const hideHint = () => { setHint(false); try { window.localStorage.setItem(HINT_KEY, "1"); } catch { /* storage blocked: hidden for now */ } };
  const scroller = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef("");
  const today = todayStr();
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);

  // pressing on empty time starts a selection; the composer opens when the pointer is released
  const [drag, setDrag] = useState<{ date: string; a: number; b: number } | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [shadow, setShadow] = useState<(Pick & { id: number }) | null>(null); // a released move, shown until the refreshed events arrive
  const colsRef = useRef<HTMLDivElement>(null);
  // a task dragged out of the all-day strip: the pointer is followed on the window, the slot under it is previewed, and releasing it over a day column makes an event
  const [taskDrag, setTaskDrag] = useState<{ text: string; x: number; y: number; slot: Pick | null } | null>(null);
  const justDragged = useRef(false);
  const range = (d: { a: number; b: number }) => selectionRange(d.a, d.b);
  const ghost = gesture?.moved ? gesture.cur : null;
  const live = drag ? { date: drag.date, ...range(drag) } : ghost ?? taskDrag?.slot ?? pick;
  useEffect(() => { setDrag(null); setPick(null); setEditing(null); setGesture(null); }, [days.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShadow(null); }, [events]); // the refreshed list already has the new place

  const byDay = useMemo(() => {
    const m: Record<string, DayEvent[]> = Object.fromEntries(days.map((d) => [d, []]));
    (events ?? []).forEach((raw) => {
      const e = shadow && nativeIdOf(raw) === shadow.id ? { ...raw, date: shadow.date, startMin: shadow.start, endMin: shadow.end } : raw;
      m[e.date]?.push(e);
    });
    for (const d of days) m[d].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
    return m;
  }, [days, events, shadow]);
  const anyAllDay = days.some((d) => byDay[d].some((e) => e.allDay) || (tasks[d]?.length ?? 0) > 0);
  const nowMin = days.includes(today) ? nowMinutes(now) : -1;
  const multi = days.length > 1;
  const cols = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };

  // scroll to now (or the first event) once per set of days; later event changes (a new own event) must not move the view
  useEffect(() => {
    const key = days.join();
    if (!events || !scroller.current || scrolledFor.current === key) return;
    scrolledFor.current = key;
    // open at the day's first event so nothing earlier hides above; with today on screen, keep "now" in view too
    // (an hour before it), unless the first event is too far back for both to fit
    const timed = events.filter((e) => !e.allDay && days.includes(e.date));
    const first = timed.length ? Math.min(...timed.map((e) => e.startMin)) : 8 * 60;
    const fits = (scroller.current.clientHeight / H) * 60 - 90;
    const at = nowMin < 0 ? first : nowMin - first <= fits ? Math.min(first, nowMin - 60) : nowMin - 60;
    scroller.current.scrollTop = Math.max(0, (at / 60) * H - 16);
  }, [events, days.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const yOf = (ev: React.PointerEvent<HTMLDivElement>) => ev.clientY - ev.currentTarget.getBoundingClientRect().top;
  const startDrag = (ev: React.PointerEvent<HTMLDivElement>, date: string) => {
    if (!onCreate || ev.button !== 0 || (ev.target as HTMLElement).closest(".ev, .composer")) return;
    const cell = cellOfY(yOf(ev), H);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    setPick(null); setEditing(null);
    setDrag({ date, a: cell, b: cell });
  };
  const moveDrag = (ev: React.PointerEvent<HTMLDivElement>, date: string) => {
    if (drag && drag.date === date) setDrag({ ...drag, b: cellOfY(yOf(ev), H) });
  };
  const endDrag = () => {
    if (!drag) return;
    setPick({ date: drag.date, ...range(drag) });
    setDrag(null);
  };
  // moving / stretching an own event: pointer capture keeps the events coming while the pointer leaves the block
  const beginGesture = (ev: React.PointerEvent, id: number, e: DayEvent, kind: Gesture["kind"]) => {
    if (!onMove || ev.button !== 0) return;
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    const at = { date: e.date, start: e.startMin, end: e.endMin };
    setGesture({ id, kind, x0: ev.clientX, y0: ev.clientY, moved: false, orig: at, cur: at });
  };
  const moveGesture = (ev: React.PointerEvent) => {
    if (!gesture) return;
    ev.stopPropagation();
    const dx = ev.clientX - gesture.x0, dy = ev.clientY - gesture.y0;
    if (!gesture.moved && Math.hypot(dx, dy) < 4) return; // a click, not a drag
    const delta = (dy / H) * 60, { orig } = gesture;
    let cur: Pick;
    if (gesture.kind === "resize") cur = { ...orig, end: resizeEnd(orig.start, orig.end, delta) };
    else {
      const rect = colsRef.current?.getBoundingClientRect();
      const date = rect ? days[columnAt(ev.clientX, rect.left, rect.width, days.length)] : orig.date;
      cur = { date, ...moveRange(orig.start, orig.end, delta) };
    }
    setGesture({ ...gesture, moved: true, cur });
  };
  const endGesture = async (ev: React.PointerEvent) => {
    if (!gesture) return;
    ev.stopPropagation();
    const g = gesture;
    setGesture(null);
    if (!g.moved) { setPick(null); setEditing(editing === g.id ? null : g.id); return; } // a plain click opens the editor
    if (SAME(g.cur, g.orig)) return;
    setShadow({ id: g.id, ...g.cur });
    const ok = (await onMove?.(g.id, { date: g.cur.date, startMin: g.cur.start, endMin: g.cur.end })) ?? false;
    if (!ok) setShadow(null);
  };
  const slotUnder = (x: number, y: number, minutes: number): Pick | null => {
    const col = document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.classList.contains("tl-col") && el.dataset.date) as HTMLElement | undefined;
    return col ? { date: col.dataset.date!, ...slotOfLength(y - col.getBoundingClientRect().top, H, minutes) } : null;
  };
  const startTaskDrag = (ev: React.PointerEvent, task: DragItem) => {
    if (!onCreate || ev.button !== 0) return;
    const text = (task.text || "").trim().slice(0, 200);
    if (!text) return;
    const x0 = ev.clientX, y0 = ev.clientY;
    let moved = false, slot: Pick | null = null;
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return; // still a click
      moved = true;
      const sc = scroller.current?.getBoundingClientRect();
      if (sc && scroller.current) { if (e.clientY < sc.top + 36) scroller.current.scrollTop -= 12; else if (e.clientY > sc.bottom - 36) scroller.current.scrollTop += 12; }
      slot = slotUnder(e.clientX, e.clientY, task.minutes ?? DEFAULT_MINUTES);
      setTaskDrag({ text, x: e.clientX, y: e.clientY, slot });
    };
    const finish = (create: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      document.body.style.userSelect = "";
      setTaskDrag(null);
      if (moved) { justDragged.current = true; setTimeout(() => { justDragged.current = false; }, 0); } // the click that ends a drag must not toggle the task
      if (create && moved && slot) void onCreate({ date: slot.date, startMin: slot.start, endMin: slot.end, title: text, kind: "plan" });
    };
    const up = () => finish(true), cancel = () => finish(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
    document.body.style.userSelect = "none";
  };
  const taskDragApi: TaskDrag = { onPointerDown: (ev, task) => startTaskDrag(ev, task), suppressClick: () => justDragged.current };
  const ownEdit = onCreate && onRename && onMove ? { rename: onRename, move: onMove, remove: onRemove } : undefined;
  const side = (i: number) => (days.length > 2 && i >= days.length - 2 ? "right" : "left"); // keep the popover inside the grid

  return (
    <div className="tlbox">
      {typeof header === "function" ? header(onCreate ? taskDragApi : undefined) : header}
      {onCreate && hint && (
        <div className="tl-tip" role="note">
          <span>{t("ev.hint")}{(anyAllDay || onAddTask) && ` ${t("td.hint")}`}</span>
          <button type="button" onClick={hideHint}>{t("ev.hintOk")}</button>
        </div>
      )}
      <div className={asideFirst ? "tl-main aside-first" : "tl-main"}>
      <div className="tlscroll"><div className={multi ? "tlw multi" : "tlw"}>
        {multi && (
          <div className="tl-head">
            <span className="gut" />
            <div className="cols" style={cols}>
              {days.map((d) => (
                <button key={d} className={d === today ? "today" : ""} onClick={() => onPickDay?.(d)}>
                  <small className={dow(d) === 0 ? "sun" : dow(d) === 6 ? "sat" : ""}>{fmt.weekdayShort(dow(d))}</small>
                  <b>{Number(d.slice(8))}</b>
                  {dayNote?.(d)}
                </button>
              ))}
            </div>
          </div>
        )}
        {taskRow === "none"
          ? days.some((d) => byDay[d].some((e) => e.allDay)) && <AllDayRow days={days} byDay={byDay} tasks={NO_TASKS} cols={cols} badge={badge} fmtDay={fmt.monthDay} edit={ownEdit} />
          : (anyAllDay || onAddTask) && <AllDayRow days={days} byDay={byDay} tasks={tasks} cols={cols} badge={badge} onToggle={onToggleTask} onAdd={onAddTask} fmtDay={fmt.monthDay} drag={onCreate ? taskDragApi : undefined} chips={taskRow === "chips"} edit={ownEdit} />}
        {error && <p className="error" style={{ padding: 16 }}>{t("common.loadFail")}</p>}
        <div className="tl" ref={scroller}>
          <div className="tl-in" style={{ height: 24 * H }}>
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="hour" style={{ top: h * H, height: H }}><span>{h === 0 || (nowMin >= 0 && Math.abs(h * 60 - nowMin) < 14) ? "" : t("hour", { h })}</span></div>
            ))}
            {/* the time now, in red in the hour gutter (the hour label it would touch steps aside) */}
            {nowMin >= 0 && <div className="nowtime" style={{ top: (nowMin / 60) * H }}>{hhmm(nowMin)}</div>}
            <div className="tl-cols" style={cols} ref={colsRef}>
              {days.map((d, i) => (
                <div key={d} data-date={d} className={`tl-col${d === today ? " today" : ""}${dow(d) === 0 || dow(d) === 6 ? " wkend" : ""}${onCreate ? " creatable" : ""}${drag?.date === d ? " dragging" : ""}`}
                  onPointerDown={(ev) => startDrag(ev, d)} onPointerMove={(ev) => moveDrag(ev, d)} onPointerUp={endDrag}
                  onPointerCancel={() => setDrag(null)}>
                  {layout(byDay[d].filter((e) => !e.allDay)).map(({ e, col, cols: n }) => {
                    const own = onCreate ? nativeIdOf(e) : null;
                    const style = {
                      top: (e.startMin / 60) * H, height: Math.max(((e.endMin - e.startMin) / 60) * H - 2, 22),
                      left: `calc(100% * ${col / n} + 1px)`, width: `calc(100% / ${n} - 3px)`, ["--ev" as string]: e.color,
                    };
                    const title = `${e.title || t("common.untitled")}\n${hhmm(e.startMin)} - ${hhmm(e.endMin)}${e.location ? `\n${e.location}` : ""}\n${e.calendar}`;
                    const body = (
                      <>
                        <b>{e.title || t("common.untitled")}</b>
                        {e.endMin - e.startMin >= 45 && <span>{hhmm(e.startMin)} - {hhmm(e.endMin)}</span>}
                      </>
                    );
                    return own !== null ? (
                      <div key={e.id} className="evwrap">
                        <button type="button" className={`ev native own${e.kind === "plan" ? " plan" : ""}${e.kind === "plan" && emphasize?.(e) ? " key" : ""}${gesture?.id === own && gesture.moved ? " moving" : ""}`} title={title} style={style}
                          onPointerDown={(ev) => beginGesture(ev, own, e, "move")} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={() => setGesture(null)}
                          onClick={(ev) => { if (ev.detail === 0) { setPick(null); setEditing(editing === own ? null : own); } }}>
                          {body}
                          {onMove && <span className="ev-resize" aria-hidden="true"
                            onPointerDown={(ev) => beginGesture(ev, own, e, "resize")} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={() => setGesture(null)} />}
                        </button>
                        {editing === own && (
                          <EventComposer initial={e.title} kind={e.kind ?? "appointment"} offerSameTitle when={fmt.monthDay(e.date)} span={{ start: e.startMin, end: e.endMin }} align={side(i)} top={(e.startMin / 60) * H}
                            days={onMove && { allDay: false, from: e.date, to: e.date }}
                            weekly={weekly ? weekly.is(e) : undefined}
                            onCancel={() => setEditing(null)}
                            onSave={async (title, kind, sameTitle, span, days, wk) => {
                              let ok = (await onRename?.(own, title, kind, sameTitle)) ?? false;
                              // switched to all day: it leaves the time grid for the all-day strip
                              if (ok && days?.allDay && onMove) ok = await onMove(own, allDayMove(days));
                              // a typed time moves the event like a drag would
                              else if (ok && span && onMove && (span.start !== e.startMin || span.end !== e.endMin)) ok = await onMove(own, { date: e.date, startMin: span.start, endMin: span.end });
                              if (ok && weekly && wk !== undefined) {
                                const after = { title, date: e.date, startMin: span?.start ?? e.startMin, endMin: span?.end ?? e.endMin };
                                await weekly.sync(e, after, wk && (kind ?? e.kind) === "plan" && !days?.allDay);
                              }
                              if (ok) setEditing(null);
                              return ok;
                            }}
                            onDelete={onRemove ? async () => { const ok = await onRemove(own); if (ok) setEditing(null); return ok; } : undefined} />
                        )}
                      </div>
                    ) : (
                      <a key={e.id} className={`ev ${eventSource(e) === "native" ? "own" : "gcal"}`} href={e.link} target="_blank" rel="noreferrer" title={title} style={style}>{body}</a>
                    );
                  })}
                  {live && live.date === d && (
                    <div className="ev draft" aria-hidden="true" style={{ top: (live.start / 60) * H, height: Math.max(((live.end - live.start) / 60) * H - 2, 22) }}>
                      <span>{hhmm(live.start)} - {hhmm(live.end)}</span>
                    </div>
                  )}
                  {pick && pick.date === d && !drag && (
                    <EventComposer when={fmt.monthDay(pick.date)} span={{ start: pick.start, end: pick.end }} kind={newKind} align={side(i)} top={(pick.start / 60) * H}
                      days={{ allDay: false, from: pick.date, to: pick.date }}
                      weekly={weekly ? false : undefined}
                      onCancel={() => setPick(null)}
                      onSave={async (title, kind, _same, span, days, wk) => {
                        const at = span ?? { start: pick.start, end: pick.end };
                        const ok = (await onCreate?.(days?.allDay
                          ? { ...allDayMove(days), title, kind: kind ?? newKind }
                          : { date: pick.date, startMin: at.start, endMin: at.end, title, kind: kind ?? newKind })) ?? false;
                        if (ok) {
                          setPick(null); hideHint();
                          if ((kind ?? newKind) === "plan" && !days?.allDay) {
                            onPlanDrawn?.(pick.date, title);
                            if (wk && weekly) await weekly.sync(null, { title, date: pick.date, startMin: at.start, endMin: at.end }, true);
                          }
                        }
                        return ok;
                      }} />
                  )}
                  {d === today && nowMin >= 0 && <div className="nowline" style={{ top: (nowMin / 60) * H }} />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div></div>
      {aside && <div className="tl-aside">{aside(onCreate ? taskDragApi : undefined)}</div>}
      </div>
      {taskDrag && <div className="task-ghost" style={{ left: taskDrag.x + 12, top: taskDrag.y + 12 }}>{taskDrag.text}</div>}
    </div>
  );
}
