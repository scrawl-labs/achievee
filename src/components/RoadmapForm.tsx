"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Field, Label, Select } from "@achievee/ui";
import { todayStr } from "@/lib/clientTime";
import {
  AREAS, MAX_AFTER, PRECISIONS, TITLE_MAX, edgeDate, inputVal, makesLoop,
  type Area, type Node, type NodeId, type Precision, type RoadItem,
} from "@/lib/roadmap";
import { askConfirm } from "./Confirm";
import { useI18n } from "./I18n";
import Icon from "./Icon";
import type { RoadSaving } from "./RoadmapView";

const addMonths = (ymd: string, n: number) => {
  const m = Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7)) - 1 + n;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`;
};

/** Add or edit one roadmap goal: what, which area, when (a stretch or one moment, as exact as you like), and what comes first. */
export default function RoadmapForm({ id, items, savings, all, onClose, onSaved, onDeleted }: {
  id?: number; items: RoadItem[]; savings: RoadSaving[]; all: Node[];
  onClose: () => void; onSaved: (id: number | null) => void; onDeleted: () => void;
}) {
  const { t } = useI18n();
  const was = id === undefined ? undefined : items.find((i) => i.id === id);
  const today = todayStr();
  const [title, setTitle] = useState(was?.title ?? "");
  const [area, setArea] = useState<Area>(was?.area ?? "work");
  const [moment, setMoment] = useState(was ? !was.end : false);
  const [prec, setPrec] = useState<Precision>(was?.prec ?? "month");
  const [start, setStart] = useState(was?.start ?? `${today.slice(0, 7)}-01`);
  const [end, setEnd] = useState(was?.end || edgeDate("month", addMonths(today, 2), "end"));
  const [after, setAfter] = useState<NodeId[]>(was?.after ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  // the dates as they'll be stored, in whole years or months when that's how exact they are
  const s = edgeDate(prec, inputVal(prec, start), moment ? "moment" : "start");
  const e = moment ? "" : edgeDate(prec, inputVal(prec, end), "end");
  const endBefore = !moment && e < s;
  const y0 = Number(today.slice(0, 4));
  const years = Array.from({ length: 41 }, (_, i) => y0 - 5 + i);

  void savings;

  const dateInput = (v: string, set: (v: string) => void, label: string, edge: "start" | "end" | "moment") => {
    const shown = inputVal(prec, v);
    const on = (raw: string) => { if (raw) set(edgeDate(prec, raw, edge)); };
    return prec === "year" ? (
      <Select aria-label={label} value={shown} onChange={(ev) => on(ev.target.value)}>
        {years.map((yy) => <option key={yy} value={yy}>{yy}</option>)}
      </Select>
    ) : <Field type={prec === "month" ? "month" : "date"} aria-label={label} value={shown} onChange={(ev) => on(ev.target.value)} />;
  };

  const save = async () => {
    if (!title.trim() || endBefore) return;
    setBusy(true); setErr("");
    const body = { ...(id !== undefined ? { id } : {}), title: title.trim(), area, start: s, end: e, prec, after };
    const r = await fetch("/api/roadmap", { method: id !== undefined ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(t("rm.fail")); return; }
    const j = id !== undefined ? null : ((await r.json().catch(() => null)) as { id?: number } | null);
    onSaved(id ?? j?.id ?? null);
  };

  const remove = async () => {
    if (id === undefined || !(await askConfirm({ title: t("rm.delAsk"), detail: t("rm.delDetail") }))) return;
    setBusy(true);
    const r = await fetch(`/api/roadmap?id=${id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(t("rm.fail")); return; }
    onDeleted();
  };

  return createPortal(
    <div className="qa-dim" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <form className="qa-sheet rm-form" role="dialog" aria-modal="true" aria-labelledby="rm-form-title" onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
        <header className="qa-head">
          <h2 id="rm-form-title">{t(id !== undefined ? "rm.editTitle" : "rm.new")}</h2>
          <button type="button" className="qa-x" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
        </header>

        <div className="rm-f">
          <Label htmlFor="rm-title">{t("rm.title")}</Label>
          <Field id="rm-title" ref={first} value={title} maxLength={TITLE_MAX} placeholder={t("rm.titlePh")} onChange={(ev) => setTitle(ev.target.value)} />
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rm.area")}</span>
          <div className="rm-pick" role="radiogroup" aria-label={t("rm.area")}>
            {AREAS.map((a) => <button key={a} type="button" role="radio" aria-checked={area === a} onClick={() => setArea(a)}>{t(`rm.a.${a}`)}</button>)}
          </div>
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rm.when")}</span>
          <div className="rm-when-row">
            <div className="rm-pick" role="radiogroup" aria-label={t("rm.when")}>
              <button type="button" role="radio" aria-checked={!moment} onClick={() => setMoment(false)}>{t("rm.span")}</button>
              <button type="button" role="radio" aria-checked={moment} onClick={() => setMoment(true)}>{t("rm.moment")}</button>
            </div>
            <div className="rm-pick" role="radiogroup" aria-label={t("rm.prec")}>
              {PRECISIONS.map((p) => <button key={p} type="button" role="radio" aria-checked={prec === p} onClick={() => setPrec(p)}>{t(`rm.p.${p}`)}</button>)}
            </div>
          </div>
          {moment ? (
            <div className="rm-dates one">{dateInput(start, setStart, t("rm.on"), "moment")}</div>
          ) : (
            <div className="rm-dates">
              {dateInput(start, setStart, t("rm.start"), "start")}
              <span aria-hidden="true">–</span>
              {dateInput(end, setEnd, t("rm.end"), "end")}
            </div>
          )}
          {endBefore && <p className="qa-err" role="alert">{t("rm.endBefore")}</p>}
        </div>

        <div className="rm-f">
          <span className="ac-label">{t("rm.after")}</span>
          <AfterList id={id} all={all} after={after} setAfter={setAfter} />
        </div>

        {err && <p className="qa-err" role="alert">{err}</p>}
        <div className={`rm-f-acts${id !== undefined ? " with-del" : ""}`}>
          {id !== undefined && <button type="button" className="rm-del" disabled={busy} onClick={() => void remove()}>{t("rm.delete")}</button>}
          <Button type="button" onClick={onClose}>{t("rm.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy || !title.trim() || endBefore}>{t("rm.save")}</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** The goals to pick from as what comes first: not itself, and not one that would make a loop (it already leads there). */
function AfterList({ id, all, after, setAfter }: { id?: NodeId; all: Node[]; after: NodeId[]; setAfter: (a: NodeId[]) => void }) {
  const { t } = useI18n();
  const others = all.filter((n) => n.id !== id).sort((a, b) => a.start - b.start);
  const loops = (n: Node) => id !== undefined && makesLoop(all, id, n.id);
  if (others.length === 0) return <p className="rm-hint">{t("rm.afterNone")}</p>;
  return (
    <>
      <p className="rm-hint">{t("rm.afterHint")}</p>
      <ul className="rm-after">
        {others.map((n) => {
          const on = after.includes(n.id), off = !on && (loops(n) || after.length >= MAX_AFTER);
          return (
            <li key={n.id}>
              <label className={off ? "off" : ""} title={loops(n) ? t("rm.loop") : undefined}>
                <input type="checkbox" checked={on} disabled={off} onChange={() => setAfter(on ? after.filter((x) => x !== n.id) : [...after, n.id])} />
                <span>{n.title}</span><small>{t(`rm.a.${n.area}`)}</small>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Only what a goal comes after, picked straight from its panel. A saving goal has nothing else to change here (its name,
 * amount and date live in Money), so this is where its arrows are set.
 */
export function BeforePick({ node, all, onClose, onSave }: { node: Node; all: Node[]; onClose: () => void; onSave: (after: NodeId[]) => Promise<boolean> }) {
  const { t } = useI18n();
  const [after, setAfter] = useState<NodeId[]>(node.after);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const save = async () => {
    setBusy(true); setErr("");
    const ok = await onSave(after);
    setBusy(false);
    if (ok) onClose(); else setErr(t("rm.fail"));
  };
  return createPortal(
    <div className="qa-dim" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <form className="qa-sheet rm-form" role="dialog" aria-modal="true" aria-labelledby="rm-before-title" onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
        <header className="qa-head">
          <h2 id="rm-before-title">{t("rm.beforeFor", { t: node.title })}</h2>
          <button type="button" className="qa-x" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
        </header>
        <div className="rm-f"><AfterList id={node.id} all={all} after={after} setAfter={setAfter} /></div>
        {err && <p className="qa-err" role="alert">{err}</p>}
        <div className="rm-f-acts">
          <Button type="button" onClick={onClose}>{t("rm.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy}>{t("rm.save")}</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
