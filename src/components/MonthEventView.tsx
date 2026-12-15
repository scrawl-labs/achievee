"use client";
import type { DayEvent } from "@/lib/types";
import { addDays, addMonths, dow, monthStart } from "@/lib/dates";
import { monthCell } from "@/lib/monthSlots";
import { layoutRow, type DayLine } from "@/lib/spanLanes";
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
  Object.values(by).forEach((l) => l.sort(order));
  // each week row is laid out on its own, so a several-day event keeps one line across the row
  const lines: Record<string, DayLine[]> = {};
  for (let r = 0; r < cells.length; r += 7) {
    const row = cells.slice(r, r + 7).filter((d): d is string => !!d);
    layoutRow(row, by).forEach((l, i) => { lines[row[i]] = l; });
  }
  const label = (e: DayEvent) => e.title || t("common.untitled");

  return (
    <div className="mgrid">
      {error && <p className="error" style={{ padding: 16 }}>{t("common.loadFail")}</p>}
      <div className="cal-head">{[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d} className={d === 6 ? "sat" : d === 0 ? "sun" : ""}>{fmt.weekdayShort(d)}</span>)}</div>
      <div className="mcells">
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="mcell empty" />;
          const c = monthCell(lines[d] ?? [], tasks[d] ?? [], MAX, (l) => l.kind !== "gap");
          return (
            <button key={d} className={`mcell${d === date ? " sel" : ""}${d === today ? " today" : ""}${dow(d) === 0 || dow(d) === 6 ? " wkend" : ""}`} onClick={() => onPickDay(d)}>
              <span className={`dnum${dow(d) === 6 ? " sat" : dow(d) === 0 ? " sun" : ""}${d === today ? " today" : ""}`}>{Number(d.slice(8))}</span>
              {c.events.map((l, li) => {
                if (l.kind === "gap") return <span key={`g${li}`} className="mev span gap" aria-hidden="true">{"\u00a0"}</span>;
                const e = l.kind === "span" ? l.piece.e : l.e;
                const cls = `mev ${eventSource(e) === "native" ? "own" : "gcal"}${e.kind === "plan" ? " plan" : ""}${e.allDay ? " all" : ""}`;
                if (l.kind === "one") return (
                  <span key={e.id} className={cls} style={{ ["--ev" as string]: e.color }}>
                    {!e.allDay && <time>{hhmm(e.startMin)}</time>}{label(e)}
                  </span>
                );
                const p = l.piece;
                // a bar: square ends where it runs on into the next cell; the label sits on its first cell and may run across the bar
                return (
                  <span key={e.id} className={`${cls} span${p.head ? " s-head" : ""}${p.tail ? " s-tail" : ""}${p.cont ? " s-cont" : ""}`} style={{ ["--ev" as string]: e.color }} title={label(e)}>
                    {p.head && <em className="span-lbl" style={{ ["--len" as string]: p.len }}>{label(e)}</em>}{"\u00a0"}
                  </span>
                );
              })}
              {c.hidden > 0 && <span className="more">{t("g.more", { n: c.hidden })}</span>}
              {c.total > 0 && <span className={`mtasks${c.done === c.total ? " all" : ""}`}><span className="check" aria-hidden="true" /><span className="mt-full">{t("g.tasksTally", { d: c.done, n: c.total })}</span><span className="mt-short" aria-hidden="true">{c.done}/{c.total}</span></span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
