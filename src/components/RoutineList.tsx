"use client";
import { useState } from "react";
import { todayStr } from "@/lib/clientTime";
import { daysLeft, dowsText, isOver, timed, type RoutineInput, type RoutineRow } from "@/lib/routines";
import { useI18n } from "./I18n";
import { hhmm } from "./TimeGrid";
import Icon from "./Icon";
import RoutineForm from "./RoutineForm";
import type { Routines } from "./useRoutines";

/**
 * The routines, one line each: when it goes in and where (the calendar or the day's to-dos). Tapping a line edits it.
 * No ticks here: what is done is ticked where it lands, in that day's to-dos.
 */
export default function RoutineList({ routines, className = "" }: { routines: Routines; className?: string }) {
  const { t, fmt } = useI18n();
  const today = todayStr();
  const [open, setOpen] = useState<RoutineRow | "new" | null>(null);
  const words = { every: t("rt.every"), weekdays: t("rt.weekdays"), weekend: t("rt.weekend") };
  const line = (r: RoutineRow) => {
    const parts = [dowsText(r.dows, fmt.weekdayShort, words)];
    if (timed(r)) parts.push(`${hhmm(r.startMin)}–${hhmm(r.endMin)}`);
    if (r.until) {
      const left = (daysLeft(r, today) ?? 0) - 1; // days after today
      parts.push(isOver(r, today) ? t("rt.over") : left === 0 ? t("rt.lastDay") : left === 1 ? t("rt.tomorrow") : t("rt.untilD", { d: fmt.monthDay(r.until) }));
    } else parts.push(r.from > today ? t("rt.since", { d: fmt.monthDay(r.from) }) : t("rt.endless"));
    return parts.join(" · ");
  };
  // what has ended sinks to the bottom, greyed, until it is deleted
  const rows = [...routines.rows].sort((a, b) => Number(isOver(a, today)) - Number(isOver(b, today)));
  return (
    <div className={`pl-g rt-list ${className}`}>
      <div className="pl-gh"><small>{t("rt.head")}</small><span>{t("rt.hintShort")}</span></div>
      {rows.map((r) => {
        const over = isOver(r, today);
        const soon = !over && r.until !== "" && (daysLeft(r, today) ?? 99) <= 3;
        return (
          <button key={r.id} type="button" className={`rt-row${over ? " over" : ""}`} onClick={() => setOpen(r)} aria-label={`${t("rt.edit")}: ${r.title}`}>
            <span className="rt-txt"><b>{r.title}</b><small className={soon ? "soon" : undefined}>{line(r)}</small></span>
            <span className="rt-tag">{t(timed(r) ? "rt.calTag" : "rt.todoTag")}</span>
          </button>
        );
      })}
      {routines.ready && rows.length === 0 && <p className="pl-empty">{t("rt.empty")}</p>}
      <button type="button" className="pl-add" onClick={() => setOpen("new")}><Icon name="plus" size={14} />{t("rt.add")}</button>
      {open && <RoutineForm routines={routines} edit={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Opening the form from elsewhere (a goal's menu) with a name already in. */
export function RoutineSeed({ routines, seed, onClose, onSaved }: { routines: Routines; seed: Partial<RoutineInput>; onClose: () => void; onSaved?: () => void }) {
  return <RoutineForm routines={routines} seed={seed} onClose={onClose} onSaved={onSaved} />;
}
