"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Field, Label } from "@achievee/ui";
import { todayStr } from "@/lib/clientTime";
import { dowsText, ROUTINE_TITLE_MAX, type RoutineInput, type RoutineRow } from "@/lib/routines";
import { askConfirm } from "./Confirm";
import { useI18n } from "./I18n";
import { hhmm } from "./TimeGrid";
import Icon from "./Icon";
import type { Routines } from "./useRoutines";

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const toMin = (v: string) => { const [h, m] = v.split(":").map(Number); return h * 60 + m; };

/**
 * Add or edit a routine: a name, its weekdays, a time or none, and from when until when. The line above the buttons says
 * where it will go ("Mon·Wed·Fri 7:00–8:00 on the calendar" / "into that day's to-dos"), so nothing is a surprise.
 */
export default function RoutineForm({ routines, edit, seed, onClose, onSaved }: {
  routines: Routines; edit?: RoutineRow; seed?: Partial<RoutineInput>; onClose: () => void; onSaved?: () => void;
}) {
  const { t, fmt } = useI18n();
  const today = todayStr();
  const was = edit ?? seed;
  const [title, setTitle] = useState(was?.title ?? "");
  const [dows, setDows] = useState<number[]>(was?.dows ?? []);
  const [withTime, setWithTime] = useState((was?.startMin ?? -1) >= 0);
  const [start, setStart] = useState(hhmm((was?.startMin ?? -1) >= 0 ? was!.startMin! : 7 * 60));
  const [end, setEnd] = useState(hhmm((was?.endMin ?? -1) >= 0 ? was!.endMin! : 8 * 60));
  const [from, setFrom] = useState(was?.from ?? today);
  const [ends, setEnds] = useState(!!was?.until);
  const [until, setUntil] = useState(was?.until || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!edit) first.current?.focus(); }, [edit]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const sm = toMin(start), em = toMin(end);
  const badTime = withTime && !(em > sm);
  const endBefore = ends && !!until && until < from;
  const days = dows.length ? dowsText(dows, fmt.weekdayShort, { every: t("rt.every"), weekdays: t("rt.weekdays"), weekend: t("rt.weekend") }) : "";
  const where = !days ? t("rt.pickDay") : withTime ? t("rt.toCal", { d: days, t: `${start}–${end}` }) : t("rt.toTodo", { d: days });
  const ready = !!title.trim() && dows.length > 0 && !badTime && !endBefore && (!ends || !!until);

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true); setErr("");
    const body: RoutineInput = { title: title.trim(), dows, startMin: withTime ? sm : -1, endMin: withTime ? em : -1, from, until: ends ? until : "" };
    const ok = edit ? await routines.update(edit.id, body) : await routines.add(body);
    setBusy(false);
    if (!ok) { setErr(t("rt.fail")); return; }
    onSaved?.();
    onClose();
  };
  const stop = async () => {
    if (!edit || !(await askConfirm({ title: t("rt.delAsk"), detail: t("rt.delDetail") }))) return;
    setBusy(true);
    const ok = await routines.remove(edit.id);
    setBusy(false);
    if (!ok) { setErr(t("rt.fail")); return; }
    onClose();
  };
  const flip = (d: number) => setDows(dows.includes(d) ? dows.filter((x) => x !== d) : [...dows, d]);

  return createPortal(
    <div className="qa-dim" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <form className="qa-sheet rm-form rt-form" role="dialog" aria-modal="true" aria-labelledby="rt-form-title" onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
        <header className="qa-head">
          <h2 id="rt-form-title">{t(edit ? "rt.edit" : "rt.new")}</h2>
          <button type="button" className="qa-x" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
        </header>

        <div className="rm-f">
          <Label htmlFor="rt-title">{t("rt.title")}</Label>
          <Field id="rt-title" ref={first} value={title} maxLength={ROUTINE_TITLE_MAX} placeholder={t("rt.titlePh")} onChange={(ev) => setTitle(ev.target.value)} />
        </div>

        <div className="rm-f">
          <span className="ac-label" id="rt-days">{t("rt.days")}</span>
          <div className="rt-dows" role="group" aria-labelledby="rt-days">
            {MON_FIRST.map((d) => (
              <button key={d} type="button" aria-pressed={dows.includes(d)} aria-label={fmt.weekdayLong(d)} onClick={() => flip(d)}>{fmt.weekdayShort(d)}</button>
            ))}
          </div>
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rt.time")}</span>
          <div className="rm-pick" role="radiogroup" aria-label={t("rt.time")}>
            <button type="button" role="radio" aria-checked={!withTime} onClick={() => setWithTime(false)}>{t("rt.noTime")}</button>
            <button type="button" role="radio" aria-checked={withTime} onClick={() => setWithTime(true)}>{t("rt.setTime")}</button>
          </div>
          {withTime && (
            <div className="rm-dates">
              <Field type="time" aria-label={t("rt.start")} value={start} onChange={(ev) => ev.target.value && setStart(ev.target.value)} />
              <span aria-hidden="true">–</span>
              <Field type="time" aria-label={t("rt.end")} value={end} onChange={(ev) => ev.target.value && setEnd(ev.target.value)} />
            </div>
          )}
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rt.start")}</span>
          <Field type="date" aria-label={t("rt.start")} value={from} onChange={(ev) => ev.target.value && setFrom(ev.target.value)} />
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rt.end")}</span>
          <div className="rm-pick" role="radiogroup" aria-label={t("rt.end")}>
            <button type="button" role="radio" aria-checked={!ends} onClick={() => setEnds(false)}>{t("rt.endless")}</button>
            <button type="button" role="radio" aria-checked={ends} onClick={() => setEnds(true)}>{t("rt.endOn")}</button>
          </div>
          {ends && <Field type="date" aria-label={t("rt.end")} value={until} min={from} onChange={(ev) => setUntil(ev.target.value)} />}
          {endBefore && <p className="qa-err" role="alert">{t("rt.endBefore")}</p>}
        </div>

        <p className={`rt-where${days && !badTime ? " on" : ""}`} role="status">{where}</p>
        {edit && <p className="rm-hint">{t("rt.changeNote")}</p>}

        {err && <p className="qa-err" role="alert">{err}</p>}
        <div className={`rm-f-acts${edit ? " with-del" : ""}`}>
          {edit && <button type="button" className="rm-del" disabled={busy} onClick={() => void stop()}>{t("rt.delete")}</button>}
          <Button type="button" onClick={onClose}>{t("rt.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy || !ready}>{t("rt.save")}</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
