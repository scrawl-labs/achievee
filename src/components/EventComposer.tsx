"use client";
import { Button, Checkbox, Chip, ChipRow, Field } from "@achievee/ui";
import { MIN_EVENT_MINUTES, type EventKind } from "@/lib/nativeEvents";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "./I18n";

export type Span = { start: number; end: number };
const toHM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromHM = (s: string) => { const [h, m] = s.split(":").map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN; };

/**
 * Small popover for naming a new event or to-do, or renaming / deleting an own event. Enter saves, Esc closes.
 * With `span`, the start and end can be typed to the minute (dragging snaps to steps); an end of 00:00 means midnight.
 */
export default function EventComposer({ initial = "", when, onSave, onCancel, onDelete, align = "left", top, placeholder, kind: initialKind, offerSameTitle, span }: {
  initial?: string; when: string; onSave: (title: string, kind?: EventKind, sameTitle?: boolean, span?: Span) => Promise<boolean>; onCancel: () => void;
  onDelete?: () => Promise<boolean>; align?: "left" | "right"; top: number | string; placeholder?: string;
  /** Own events only: an appointment shows in Upcoming, a plan block does not. Omit for to-dos. */
  kind?: EventKind;
  /** Editing: once the kind is switched, offer to switch every event with the same title too (for events made before kinds). */
  offerSameTitle?: boolean;
  /** Timed events: the start and end in minutes from midnight, editable here. */
  span?: Span;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(initial);
  const [kind, setKind] = useState<EventKind | undefined>(initialKind);
  const [sameTitle, setSameTitle] = useState(false);
  const kindChanged = offerSameTitle && kind !== initialKind;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [start, setStart] = useState(span ? toHM(span.start) : "");
  const [end, setEnd] = useState(span ? toHM(span.end) : "");
  const s = fromHM(start), e0 = fromHM(end), e = e0 === 0 ? 24 * 60 : e0; // 00:00 as an end is the end of the day
  const timeOpen = !!span && !(Number.isFinite(s) && Number.isFinite(e)); // a time field is still being typed
  const timeBad = !!span && !timeOpen && e - s < MIN_EVENT_MINUTES;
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
      onSubmit={(ev) => { ev.preventDefault(); if (title.trim() && !busy && !timeBad && !timeOpen) run(() => onSave(title.trim(), kind, kindChanged && sameTitle, span ? { start: s, end: e } : undefined)); }}>
      <Field ref={input} value={title} maxLength={200} placeholder={label} aria-label={label} onChange={(e) => setTitle(e.target.value)} />
      {span && (
        <div className="composer-time">
          <Field type="time" step={60} value={start} required aria-label={t("ev.start")} onChange={(ev) => setStart(ev.target.value)} />
          <span aria-hidden="true">–</span>
          <Field type="time" step={60} value={end} required aria-label={t("ev.end")} aria-invalid={timeBad || undefined} onChange={(ev) => setEnd(ev.target.value)} />
        </div>
      )}
      {timeBad && <small className="error">{t("ev.timeBad", { n: MIN_EVENT_MINUTES })}</small>}
      {kind && (
        <ChipRow className="composer-kind" role="group" aria-label={t("ev.kind")}>
          <Chip selected={kind === "appointment"} onClick={() => pick("appointment")}>{t("ev.appointment")}</Chip>
          <Chip selected={kind === "plan"} onClick={() => pick("plan")}>{t("ev.plan")}</Chip>
        </ChipRow>
      )}
      {kindChanged && (
        <label className="composer-same"><Checkbox shape="square" checked={sameTitle} onChange={(e) => setSameTitle(e.target.checked)} />{t("ev.sameTitle")}</label>
      )}
      <small className="muted">{when}{kind && ` · ${kind === "appointment" ? t("ev.appointmentHint") : t("ev.planHint")}`}</small>
      {failed && <small className="error">{t("common.loadFail")}</small>}
      <div className="composer-actions">
        {onDelete && <Button variant="danger" type="button" disabled={busy} onClick={() => run(onDelete)}>{t("common.delete")}</Button>}
        <span className="grow" />
        <Button type="button" onClick={onCancel}>{t("common.cancel")}</Button>
        <Button variant="primary" type="submit" disabled={busy || !title.trim() || timeBad || timeOpen}>{t("common.save")}</Button>
      </div>
    </form>
  );
}
