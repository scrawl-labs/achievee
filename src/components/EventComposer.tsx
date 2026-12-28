"use client";
import { Button, Checkbox, Chip, ChipRow, Field } from "@achievee/ui";
import { MAX_SPAN_DAYS, MIN_EVENT_MINUTES, spanDays, type EventDays, type EventKind } from "@/lib/nativeEvents";
import { addDays, dow } from "@/lib/dates";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "./I18n";

export type Span = { start: number; end: number };
/** Own events: the first and last day (the same for one day) and whether it is all-day. Only all-day events span days. */
export type Days = EventDays;
const toHM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromHM = (s: string) => { const [h, m] = s.split(":").map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN; };

/**
 * Small popover for naming a new event or to-do, or renaming / deleting an own event. Enter saves, Esc closes.
 * With `span`, the start and end can be typed to the minute (dragging snaps to steps); an end of 00:00 means midnight.
 * With `days`, "all day · several days" opens a switch and the first and last day (the times go away while it is on).
 */
export default function EventComposer({ initial = "", when, onSave, onCancel, onDelete, align = "left", top, placeholder, kind: initialKind, offerSameTitle, span, days, weekly: initialWeekly }: {
  initial?: string; when: string; onSave: (title: string, kind?: EventKind, sameTitle?: boolean, span?: Span, days?: Days, weekly?: boolean) => Promise<boolean>; onCancel: () => void;
  onDelete?: () => Promise<boolean>; align?: "left" | "right"; top: number | string; placeholder?: string;
  /** Own events only: an appointment shows in Upcoming, a plan block does not. Omit for to-dos. */
  kind?: EventKind;
  /** Editing: once the kind is switched, offer to switch every event with the same title too (for events made before kinds). */
  offerSameTitle?: boolean;
  /** Timed events: the start and end in minutes from midnight, editable here. */
  span?: Span;
  /** Own events: the day(s) it is on; offers switching to an all-day event over one or more days. */
  days?: Days;
  /** Plan blocks: whether it comes back every week on this weekday at this time. Omit to not offer it. */
  weekly?: boolean;
}) {
  const { t, fmt } = useI18n();
  const [allDay, setAllDay] = useState(!!days?.allDay);
  const [from, setFrom] = useState(days?.from ?? "");
  const [to, setTo] = useState(days?.to ?? "");
  const n = allDay && from && to ? spanDays(from, to) : 1;
  const tooLong = n > MAX_SPAN_DAYS;
  const dayLabel = (d: string) => `${fmt.monthDay(d)} (${fmt.weekdayShort(dow(d))})`;
  const pickFrom = (d: string) => { if (!d) return; setFrom(d); if (to < d) setTo(d); };
  const pickTo = (d: string) => { if (d) setTo(d < from ? from : d); };
  const timed = (!!span || !!days) && !allDay; // the time fields are shown
  const [title, setTitle] = useState(initial);
  const [kind, setKind] = useState<EventKind | undefined>(initialKind);
  const [sameTitle, setSameTitle] = useState(false);
  const [weekly, setWeekly] = useState(!!initialWeekly);
  const kindChanged = offerSameTitle && kind !== initialKind;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // an all-day event switched back to timed starts at 9 for an hour
  const [start, setStart] = useState(span ? toHM(span.start) : days ? "09:00" : "");
  const [end, setEnd] = useState(span ? toHM(span.end) : days ? "10:00" : "");
  const s = fromHM(start), e0 = fromHM(end), e = e0 === 0 ? 24 * 60 : e0; // 00:00 as an end is the end of the day
  const timeOpen = timed && !(Number.isFinite(s) && Number.isFinite(e)); // a time field is still being typed
  const timeBad = timed && !timeOpen && e - s < MIN_EVENT_MINUTES;
  const blocked = timeBad || timeOpen || (allDay && tooLong);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  // a chip click leaves focus on the input, so Enter still saves
  const pick = (k: EventKind) => { setKind(k); input.current?.focus({ preventScroll: true }); };
  // focus without scrolling, then bring the whole popover into view (it can open near the bottom of the time grid)
  useEffect(() => { input.current?.focus({ preventScroll: true }); input.current?.select(); form.current?.scrollIntoView?.({ block: "nearest" }); }, []);

  const run = async (job: () => Promise<boolean>) => {
    setBusy(true); setFailed(false);
    const ok = await job();
    setBusy(false);
    if (!ok) setFailed(true);
  };
  const label = placeholder ?? t("ev.titlePh");
  return (
    <form ref={form} className="composer" style={{ top, [align]: 2 }} role="dialog" aria-label={when}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancel(); } }}
      onSubmit={(ev) => { ev.preventDefault(); if (title.trim() && !busy && !blocked) run(() => onSave(title.trim(), kind, kindChanged && sameTitle, timed ? { start: s, end: e } : undefined, days && { allDay, from, to: allDay ? to : from }, initialWeekly === undefined ? undefined : weekly)); }}>
      <Field ref={input} value={title} maxLength={200} placeholder={label} aria-label={label} onChange={(e) => setTitle(e.target.value)} />
      {allDay && (
        <>
          <button type="button" role="switch" aria-checked="true" className="composer-switch" onClick={() => { setAllDay(false); input.current?.focus({ preventScroll: true }); }}>
            <span>{t("common.allDay")}</span><i aria-hidden="true" />
          </button>
          <div className="composer-dates">
            <DateBox label={t("ev.start")} value={from} text={dayLabel(from)} onChange={pickFrom} />
            <span aria-hidden="true">→</span>
            <DateBox label={t("ev.end")} value={to} min={from} max={addDays(from, MAX_SPAN_DAYS - 1)} text={dayLabel(to)} onChange={pickTo} />
          </div>
          {tooLong && <small className="error">{t("ev.tooLong", { n: MAX_SPAN_DAYS })}</small>}
        </>
      )}
      {timed && (
        <div className="composer-time">
          <Field type="time" step={60} value={start} required aria-label={t("ev.start")} onChange={(ev) => setStart(ev.target.value)} />
          <span aria-hidden="true">–</span>
          <Field type="time" step={60} value={end} required aria-label={t("ev.end")} aria-invalid={timeBad || undefined} onChange={(ev) => setEnd(ev.target.value)} />
        </div>
      )}
      {timeBad && <small className="error">{t("ev.timeBad", { n: MIN_EVENT_MINUTES })}</small>}
      {days && !allDay && <button type="button" className="composer-more" onClick={() => { setAllDay(true); input.current?.focus({ preventScroll: true }); }}>+ {t("ev.allDayMany")}</button>}
      {kind && (
        <ChipRow className="composer-kind" role="group" aria-label={t("ev.kind")}>
          <Chip selected={kind === "appointment"} onClick={() => pick("appointment")}>{t("ev.appointment")}</Chip>
          <Chip selected={kind === "plan"} onClick={() => pick("plan")}>{t("ev.plan")}</Chip>
        </ChipRow>
      )}
      {initialWeekly !== undefined && kind === "plan" && !allDay && days && (
        <label className="composer-same"><Checkbox shape="square" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />{t("ev.weekly", { d: fmt.weekdayLong(dow(days.from)) })}</label>
      )}
      {kindChanged && (
        <label className="composer-same"><Checkbox shape="square" checked={sameTitle} onChange={(e) => setSameTitle(e.target.checked)} />{t("ev.sameTitle")}</label>
      )}
      <small className="muted">{allDay ? (from === to ? dayLabel(from) : `${fmt.monthDay(from)} – ${fmt.monthDay(to)} · ${t("ev.nDays", { n })}`) : when}{kind && ` · ${kind === "appointment" ? t("ev.appointmentHint") : t("ev.planHint")}`}</small>
      {failed && <small className="error">{t("common.loadFail")}</small>}
      <div className="composer-actions">
        {onDelete && <Button variant="danger" type="button" disabled={busy} onClick={() => run(onDelete)}>{t("common.delete")}</Button>}
        <span className="grow" />
        <Button type="button" onClick={onCancel}>{t("common.cancel")}</Button>
        <Button variant="primary" type="submit" disabled={busy || !title.trim() || blocked}>{t("common.save")}</Button>
      </div>
    </form>
  );
}

/** A day shown as text ("December 20 (Sun)"), with the native date picker over it. */
function DateBox({ label, value, text, min, max, onChange }: { label: string; value: string; text: string; min?: string; max?: string; onChange: (d: string) => void }) {
  return (
    <label className="composer-date">
      <small>{label}</small><b>{text}</b>
      <input type="date" value={value} min={min} max={max} aria-label={label} onChange={(e) => onChange(e.target.value)}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* older browsers open it themselves */ } }} />
    </label>
  );
}
