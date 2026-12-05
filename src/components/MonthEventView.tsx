"use client";
import type { DayEvent } from "@/lib/types";
import { addDays, addMonths, dow, monthStart } from "@/lib/dates";
import { monthCell } from "@/lib/monthSlots";
import { eventSource } from "@/lib/calendarSources";
import { useEvents } from "./useEvents";
import { useTasksRange } from "./useTasksRange";
import { hhmm } from "./TimeGrid";
import { todayStr } from "@/lib/clientTime";
import { useI18n } from "./I18n";

const MAX = 3;
const order = (a: DayEvent, b: DayEvent) => Number(b.allDay) - Number(a.allDay) || a.startMin - b.startMin;

export default function MonthEventView({ date, onPickDay }: { date: string; onPickDay: (d: string) => void }) {
  const { t, fmt } = useI18n();
  const first = monthStart(date), next = addMonths(first, 1);
  const { events, error } = useEvents(first, next);
  const { byDate: tasks } = useTasksRange(first, addDays(next, -1));
  const today = todayStr();
  const lead = (dow(first) + 6) % 7;
  const count = Number(addDays(next, -1).slice(8));
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => addDays(first, i))] as (string | null)[];
  const by: Record<string, DayEvent[]> = {};
  (events ?? []).forEach((e) => (by[e.date] ??= []).push(e));

  return (
    <div className="mgrid">
      {error && <p className="error" style={{ padding: 16 }}>{t("common.loadFail")}</p>}
      <div className="cal-head">{[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d} className={d === 6 ? "sat" : d === 0 ? "sun" : ""}>{fmt.weekdayShort(d)}</span>)}</div>
      <div className="mcells">
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="mcell empty" />;
          const list = (by[d] ?? []).sort(order);
          const c = monthCell(list, tasks[d] ?? [], MAX);
          return (
            <button key={d} className={`mcell${d === date ? " sel" : ""}${d === today ? " today" : ""}${dow(d) === 0 || dow(d) === 6 ? " wkend" : ""}`} onClick={() => onPickDay(d)}>
              <span className={`dnum${dow(d) === 6 ? " sat" : dow(d) === 0 ? " sun" : ""}${d === today ? " today" : ""}`}>{Number(d.slice(8))}</span>
              {c.events.map((e) => (
                <span key={e.id} className={`mev ${eventSource(e) === "native" ? "own" : "gcal"}${e.kind === "plan" ? " plan" : ""}${e.allDay ? " all" : ""}`} style={{ ["--ev" as string]: e.color }}>
                  {!e.allDay && <time>{hhmm(e.startMin)}</time>}{e.title || t("common.untitled")}
                </span>
              ))}
              {c.hidden > 0 && <span className="more">{t("g.more", { n: c.hidden })}</span>}
              {c.total > 0 && <span className={`mtasks${c.done === c.total ? " all" : ""}`}><span className="check" aria-hidden="true" /><span className="mt-full">{t("g.tasksTally", { d: c.done, n: c.total })}</span><span className="mt-short" aria-hidden="true">{c.done}/{c.total}</span></span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
