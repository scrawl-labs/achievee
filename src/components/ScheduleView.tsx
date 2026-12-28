"use client";
import type { EventKind } from "@/lib/nativeEvents";
import { Button, ButtonLink, Tabs } from "@achievee/ui";
import GCalLogo from "./GCalLogo";
import DayView from "./DayView";
import WeekView from "./WeekView";
import MonthEventView from "./MonthEventView";
import AgendaView from "./AgendaView";
import PlanView from "./PlanView";
import type { Key } from "@/lib/i18n";
import { useI18n } from "./I18n";
import { useWide } from "./useWide";
import { startGoogleConnect, useGoogleStatus } from "./useGoogleStatus";

export const GMODES: readonly (readonly [string, Key])[] = [["DAY", "g.day"], ["WEEK", "g.week"], ["MONTH", "g.month"], ["AGENDA", "g.agenda"]];
/** PLAN: planning a week (opened by "plan next week", not one of the view tabs). */
export type GMode = "DAY" | "WEEK" | "MONTH" | "AGENDA" | "PLAN";

/** The schedule toolbar, drawn in the page header: day / week / month / list on the left, the Google actions on the right (just the logo on phones). */
export function ScheduleBar({ mode, setMode, onCalendars, onPlan }: { mode: GMode; setMode: (m: GMode) => void; onCalendars?: () => void; onPlan?: () => void }) {
  const { t } = useI18n();
  const { status } = useGoogleStatus();
  const wide = useWide();
  const inSide = wide && mode === "DAY"; // the day view lists these beside the grid (GoogleSide), so the header keeps only the views
  return (
    <div className="sched-bar">
      <Tabs variant="segment" label={t("nav.google")} value={mode} onChange={setMode} items={GMODES.map(([k, label]) => ({ value: k as GMode, label: t(label) }))} />
      {onPlan && <button type="button" className="sched-plan" aria-pressed={mode === "PLAN"} onClick={onPlan}><span className="sched-plan-l">{t("plan.open")}</span><span className="sched-plan-s">{t("plan.openShort")}</span></button>}
      {!inSide && <div className="sched-actions">
        {status === "connected" && onCalendars && <Button variant="ghost" size="sm" onClick={onCalendars}>{t("g.pickCals")}</Button>}
        <ButtonLink variant="ghost" size="sm" className="gcal" href="https://calendar.google.com/calendar/u/0/r" target="_blank" rel="noreferrer" aria-label={t("g.open")} title={t("g.open")}>
          <GCalLogo size={16} /><span className="gcal-label">{t("g.open")}</span>
        </ButtonLink>
      </div>}
    </div>
  );
}

/** Our calendar: day / week / month / agenda views (the toolbar is ScheduleBar, in the page header). */
export default function ScheduleView({ sel, setSel, mode, setMode, newKind, onCalendars }: {
  sel: string; setSel: (d: string) => void; mode: GMode; setMode: (m: GMode) => void; onCalendars?: () => void;
  newKind?: EventKind; // the kind a new own event starts as (appointment when opened from Upcoming's "add")
}) {
  const { t } = useI18n();
  const { status } = useGoogleStatus();
  const linkKey: Key | null = status === "none" ? "gc.connect" : status === "revoked" ? "gc.linkRevoked" : null; // connected / still loading: nothing, so no flash
  const pick = (d: string) => { setSel(d); setMode("DAY"); };
  return (
    <>
      {linkKey && <button type="button" className="glink" onClick={startGoogleConnect}>{t(linkKey)}</button>}
      {mode === "DAY" && <DayView date={sel} newKind={newKind} onPickDay={setSel} onCalendars={onCalendars} />}
      {mode === "WEEK" && <WeekView date={sel} onPickDay={pick} newKind={newKind} />}
      {mode === "MONTH" && <MonthEventView date={sel} onPickDay={pick} />}
      {mode === "AGENDA" && <AgendaView date={sel} onPickDay={pick} />}
      {mode === "PLAN" && <PlanView date={sel} onPickDay={pick} />}
    </>
  );
}
