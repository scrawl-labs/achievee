"use client";
import { useState } from "react";
import type { DayEvent } from "@/lib/types";
import type { TaskEntry } from "@/lib/taskList";
import { eventSource } from "@/lib/calendarSources";
import { allDayMove, nativeIdOf, type EventKind, type NativeMove } from "@/lib/nativeEvents";
import { dayOfSpan, layoutRow } from "@/lib/spanLanes";
import { useI18n } from "./I18n";
import EventComposer from "./EventComposer";
import Icon from "./Icon";
import TaskChip, { type TaskDrag } from "./TaskChip";

/** Tasks shown per day before "+N more". Events are never hidden (they were never capped), so the row grows by at most this many chips per day until expanded. */
export const TASK_CAP = 3;
const NO_TASKS: TaskEntry[] = [];

/** Editing own all-day events from the strip (rename, change the days or make it timed again, delete). */
export type AllDayEdit = {
  rename: (id: number, title: string, kind?: EventKind, sameTitle?: boolean) => Promise<boolean>;
  move: (id: number, to: NativeMove) => Promise<boolean>;
  remove?: (id: number) => Promise<boolean>;
};

/**
 * The all-day strip of the time grid: all-day events, then the day's tasks (no time of their own). One toggle expands every column.
 * An event over several days is one bar across the columns (one line for the whole week), and says which of its days this is.
 * With `onAdd` each day gets a "+" that opens a small box for a new own to-do; with `drag` the tasks can be dragged onto the grid;
 * with `edit` own all-day events open the event composer.
 */
export default function AllDayRow({ days, byDay, tasks, cols, badge, onToggle, onAdd, drag, fmtDay, chips = false, edit, onPickDay }: {
  days: string[]; byDay: Record<string, DayEvent[]>; tasks: Record<string, TaskEntry[]>; cols: React.CSSProperties;
  badge: boolean; onToggle?: (id: number, done: boolean) => void;
  onAdd?: (date: string, text: string) => Promise<boolean>; drag?: TaskDrag; fmtDay?: (date: string) => string;
  /** One day only: every to-do as a chip in one sideways-scrolling row (no "+N more"). */
  chips?: boolean;
  edit?: AllDayEdit;
  /** Several days: each day also gets a small "done/all" count that opens that day (the phone week shows it instead of the chips). */
  onPickDay?: (date: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // "<event id>@<day>": the composer opens under the chip that was clicked
  const wide = days.length === 1;
  const lines = layoutRow(days, Object.fromEntries(days.map((d) => [d, byDay[d].filter((e) => e.allDay)])));
  const fmt = fmtDay ?? ((d: string) => d);
  const align = (i: number) => (days.length > 2 && i >= days.length - 2 ? "right" : "left");
  return (
    <div className="tl-allday">
      <span className="gut" />
      <div className="cols" style={cols}>
        {days.map((d, i) => {
          const ts = tasks[d] ?? NO_TASKS;
          const shown = open || chips ? ts : ts.slice(0, TASK_CAP);
          const hidden = ts.length - shown.length;
          return (
            <div key={d} className={`adcol${chips ? " chips" : ""}`}>
              {lines[i].map((l, li) => {
                if (l.kind === "gap") return <span key={`g${li}`} className="chipday span gap" aria-hidden="true">{" "}</span>;
                const e = l.kind === "span" ? l.piece.e : l.e;
                const p = l.kind === "span" ? l.piece : null;
                const title = e.title || t("common.untitled");
                const of = dayOfSpan(e, d);
                const cls = `chipday ${eventSource(e) === "native" ? "own" : "gcal"}${e.kind === "plan" ? " plan" : ""}${p ? ` span${p.head ? " s-head" : ""}${p.tail ? " s-tail" : ""}${p.cont ? " s-cont" : ""}` : ""}`;
                // one column: the whole label with the day count; several columns: the title once, on the bar's first cell
                const body = wide || chips || !p ? (
                  <>
                    <span className="cd-t">{title}</span>
                    {of && <small className="cd-of">{t("ev.dayOf", { i: of.i, n: of.n })}{wide && !chips && ` · ${t("ev.until", { d: fmt(e.spanTo!) })}`}</small>}
                  </>
                ) : <>{p.head && <em className="span-lbl" style={{ ["--len" as string]: p.len }}>{title}</em>}{" "}</>;
                const label = of ? `${title} · ${t("ev.dayOf", { i: of.i, n: of.n })}` : title;
                const own = edit ? nativeIdOf(e) : null;
                if (own === null || !edit) return <a key={e.id} className={cls} href={e.link} target="_blank" rel="noreferrer" title={label} style={{ ["--ev" as string]: e.color }}>{body}</a>;
                const key = `${e.id}@${d}`;
                const from = e.spanFrom ?? e.date, to = e.spanTo ?? e.date;
                return (
                  <span key={e.id} className="cd-wrap">
                    <button type="button" className={cls} title={label} aria-expanded={editing === key} style={{ ["--ev" as string]: e.color }}
                      onClick={() => setEditing(editing === key ? null : key)}>{body}</button>
                    {editing === key && (
                      <EventComposer initial={e.title} kind={e.kind ?? "appointment"} offerSameTitle when={fmt(d)} top="100%" align={align(i)}
                        days={{ allDay: true, from, to }}
                        onCancel={() => setEditing(null)}
                        onSave={async (newTitle, kind, sameTitle, span, next) => {
                          let ok = await edit.rename(own, newTitle, kind, sameTitle);
                          if (ok && next?.allDay && (next.from !== from || next.to !== to)) ok = await edit.move(own, allDayMove(next));
                          // switched off "all day": back on the time grid, on its first day
                          else if (ok && next && !next.allDay && span) ok = await edit.move(own, { date: next.from, startMin: span.start, endMin: span.end, allDay: false });
                          if (ok) setEditing(null);
                          return ok;
                        }}
                        onDelete={edit.remove ? async () => { const ok = await edit.remove!(own); if (ok) setEditing(null); return ok; } : undefined} />
                    )}
                  </span>
                );
              })}
              {!wide && !chips && onPickDay && ts.length > 0 && (() => {
                const done = ts.filter((tk) => tk.done).length;
                return (
                  <button type="button" className={`tk-count${done === ts.length ? " all" : ""}`} onClick={() => onPickDay(d)}
                    aria-label={`${fmt(d)} · ${t("task.count", { done, total: ts.length })}`}>
                    <span className="check" aria-hidden="true" />{`${done}/${ts.length}`}
                  </button>
                );
              })()}
              {shown.map((tk) => <TaskChip key={tk.key} task={tk} badge={badge} onToggle={onToggle} drag={drag} />)}
              {hidden > 0 && <button type="button" className="more tk-more" aria-expanded={false} onClick={() => setOpen(true)}>{t("g.more", { n: hidden })}</button>}
              {open && ts.length > TASK_CAP && <button type="button" className="more tk-more" aria-expanded onClick={() => setOpen(false)}>{t("task.less")}</button>}
              {onAdd && (
                <button type="button" className={`tk-add${wide ? " wide" : ""}`} aria-label={t("td.add")} aria-expanded={adding === d} onClick={() => setAdding(adding === d ? null : d)}>
                  <Icon name="plus" size={14} />{wide && <span>{t("td.add")}</span>}
                </button>
              )}
              {onAdd && adding === d && (
                <EventComposer placeholder={t("td.ph")} when={`${t("td.add")} · ${fmt(d)}`} top="100%" align={align(i)}
                  onCancel={() => setAdding(null)}
                  onSave={async (text) => { const ok = await onAdd(d, text); if (ok) setAdding(null); return ok; }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
