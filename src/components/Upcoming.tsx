"use client";
import { Button } from "@achievee/ui";
import { useEffect, useMemo, useState } from "react";
import { addDays } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import { eventSource } from "@/lib/calendarSources";
import { ddayLabel, selectUpcoming, UPCOMING_DAYS, UPCOMING_MAX } from "@/lib/upcoming";
import { dayOfSpan } from "@/lib/spanLanes";
import { useEvents } from "./useEvents";
import { LoadFail, SkelRows } from "./Dash";
import { hhmm, nowMinutes } from "./TimeGrid";
import { useI18n } from "./I18n";
import Icon from "./Icon";

/**
 * The next two weeks at the top of the Log tab, so a plan booked for next week shows up while writing today's to-dos.
 * A row opens that day in the Calendar tab; `onOpen(date, "AGENDA")` is the "see all" list.
 */
/** Phones list fewer rows, so the month is still near the top of the Home tab. */
function useRowCap() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 860px)");
    const read = () => setNarrow(q.matches);
    read(); q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, []);
  return narrow ? 3 : UPCOMING_MAX;
}

export default function Upcoming({ onOpen }: { onOpen: (date: string, mode: "DAY" | "AGENDA", kind?: "appointment") => void }) {
  const { t, fmt } = useI18n();
  const today = todayStr();
  const { events, error, reload } = useEvents(today, addDays(today, UPCOMING_DAYS));
  const cap = useRowCap();
  const up = useMemo(() => (events ? selectUpcoming(events, today, nowMinutes(new Date()), UPCOMING_DAYS, cap) : null), [events, today, cap]);
  const hidden = up ? up.more + up.google : 0; // rows left out: the rest of the own ones, and Google's when there are own ones

  return (
    <section className="upcoming" aria-labelledby="up-title">
      <div className="up-head">
        <h4 id="up-title">{t("up.title")}</h4>
        <Button variant="ghost" className="up-add" type="button" aria-label={t("up.add")} onClick={() => onOpen(today, "DAY", "appointment")}><Icon name="plus" size={14} />{t("common.add")}</Button>
      </div>
      {error && !events && <LoadFail inline onRetry={reload} />}
      {!error && !events && <SkelRows n={3} kind="open" />}
      {up && up.rows.length === 0 && !hidden && (
        <div className="up-empty">
          <p>{t("up.empty")}</p>
          <small className="muted">{t("up.emptyHint")}</small>
        </div>
      )}
      {up && up.rows.length > 0 && (
        <ul>
          {up.rows.map((e) => {
            const d = ddayLabel(e.date, today);
            const own = eventSource(e) === "native";
            // several days: one row with the whole range; once it has started, which day of it today is
            const of = dayOfSpan(e, e.date);
            const when = of && of.i > 1 ? t("ev.dayOf", { i: of.i, n: of.n }) : e.allDay ? t("common.allDay") : hhmm(e.startMin);
            const range = of ? `${fmt.shortDay(e.spanFrom!)} – ${fmt.shortDay(e.spanTo!)} · ${t("ev.nDays", { n: of.n })}` : fmt.shortDay(e.date);
            return (
              <li key={e.id}>
                {/* when, the calendar's colour, what: a plain line, the day's count-down in the accent only when it is today */}
                <button type="button" className="up-row" aria-label={`${e.title || t("common.untitled")} · ${t("up.open", { day: fmt.shortDay(e.date) })}`} onClick={() => onOpen(e.date, "DAY")}>
                  <span className="up-when"><b className={d.key === "up.today" ? "now" : ""}>{t(d.key, { n: d.n ?? 0 })}</b><small>{when}</small></span>
                  <i className="up-bar" style={own ? undefined : { background: e.color }} />
                  <span className="up-what"><b>{e.title || t("common.untitled")}</b><small>{range}{own ? "" : ` · ${e.calendar}`}</small></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {up && hidden > 0 && (
        <div className="more-line"><button type="button" className="up-more" onClick={() => onOpen(today, "AGENDA")}>{t("up.allN", { n: up.rows.length + hidden, w: UPCOMING_DAYS / 7 })}<Icon name="right" size={12} /></button></div>
      )}
    </section>
  );
}
