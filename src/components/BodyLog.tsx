"use client";
import { Button, Field, IconButton } from "@achievee/ui";
import { useState } from "react";
import { METRICS, type BodyRow, type Metric, latestChange, show } from "@/lib/body";
import type { Key } from "@/lib/i18n";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import Icon from "./Icon";
import { askConfirm } from "./Confirm";
import DatePicker from "./DatePicker";
import { Panel, useWidth } from "./Dash";

const send = (url: string, method: string, body?: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const UNIT: Record<Metric, string> = { fat: "%", muscle: "kg", weight: "kg" };
const label = (m: Metric) => `body.${m}` as Key;
type Form = { date: string; weight: string; fat: string; muscle: string };
const blank = (date: string): Form => ({ date, weight: "", fat: "", muscle: "" });
const filled = (f: Form) => METRICS.some((m) => f[m].trim() !== "");

/** Line chart of one metric over time, spaced by date, drawn at the panel's width. */
function Trend({ rows, metric }: { rows: BodyRow[]; metric: Metric }) {
  const { fmt } = useI18n();
  const [ref, W] = useWidth();
  const pts = rows.filter((r) => r[metric] !== undefined).map((r) => ({ d: r.date, t: Date.parse(r.date), v: r[metric]! })).sort((a, b) => a.t - b.t).slice(-30);
  if (pts.length < 2) return null;
  const H = 220, L = 40, R = 16, T = 26, B = 26, w = Math.max(W, 260);
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const min = Math.min(...pts.map((p) => p.v)), max = Math.max(...pts.map((p) => p.v)), span = Math.max(max - min, 4);
  // a flat stretch is centred in a small window, so the axis labels never sit on top of each other
  const lo = Math.floor((min + max) / 2 - span / 2 - span * 0.15), hi = Math.ceil((min + max) / 2 + span / 2 + span * 0.15);
  const ticks = [lo, (lo + hi) / 2, hi];
  const x = (t: number) => L + ((t - t0) / Math.max(t1 - t0, 1)) * (w - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const last = pts[pts.length - 1], prev = pts[pts.length - 2];
  // the latest value sits on the side of the point away from the line coming into it
  const below = prev.v > last.v;
  const line = pts.map((p) => `${x(p.t)},${y(p.v)}`).join(" ");
  const md = (d: string) => fmt.monthDay(d);
  return (
    <div className="st-chart" ref={ref}>
      {W > 0 && (
        <svg className="body-chart" width={w} height={H} role="img" aria-label={pts.map((p) => `${md(p.d)} ${show(p.v)}${UNIT[metric]}`).join(", ")}>
          {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="st-grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{show(v)}</text></g>)}
          <polygon className="area" points={`${x(pts[0].t)},${y(lo)} ${line} ${x(last.t)},${y(lo)}`} />
          <polyline fill="none" className="line" points={line} />
          {pts.map((p) => <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={3.5} className="dot"><title>{`${md(p.d)}  ${show(p.v)}${UNIT[metric]}`}</title></circle>)}
          <text x={x(last.t)} y={y(last.v) + (below ? 22 : -12)} textAnchor="end" className="now">{show(last.v)}{UNIT[metric]}</text>
          <text x={L} y={H - 6}>{md(pts[0].d)}</text>
          <text x={w - R} y={H - 6} textAnchor="end">{md(last.d)}</text>
        </svg>
      )}
    </div>
  );
}

/** Body composition log (InBody and similar): the point is the body-fat trend, not the scale. */
export default function BodyLog({ sel, setSel }: { sel: string; setSel: (d: string) => void }) {
  const { t, fmt } = useI18n();
  const { data, reload } = useApi<BodyRow[]>("/api/body");
  const rows = data ?? [];
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<Metric>("fat");
  const [f, setF] = useState<Form>(blank(sel));
  const [editId, setEditId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Form>(blank(sel));

  const payload = (v: Form) => ({ date: v.date, weight: v.weight, fat: v.fat, muscle: v.muscle });
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filled(f)) return;
    const r = await send("/api/body", "POST", payload({ ...f, date: sel }));
    if (r.ok) { setF(blank(sel)); setOpen(false); reload(); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editId === null || !filled(draft)) return;
    const r = await send("/api/body", "PATCH", { id: editId, ...payload(draft) });
    if (r.ok) { setEditId(null); reload(); }
  };
  const del = async (id: number, date: string) => { if (!(await askConfirm({ title: t("confirm.delete"), detail: fmt.monthDay(date) }))) return; await send(`/api/body?id=${id}`, "DELETE"); reload(); };
  const fields = (v: Form, set: (v: Form) => void) => METRICS.map((m) => (
    <Field key={m} placeholder={`${t(label(m))} (${UNIT[m]})`} inputMode="decimal" value={v[m]} onChange={(e) => set({ ...v, [m]: e.target.value })} aria-label={t(label(m))} />
  ));
  const tiles = METRICS.map((m) => ({ m, c: latestChange(rows, m) })).filter((x) => x.c);

  const sign = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${show(Math.abs(d))}`;
  const shown = tiles.some((x) => x.m === metric) ? metric : tiles[0]?.m ?? metric;

  return (
    <>
      {tiles.length > 0 && (
        <div className={`st-kpis num n${Math.max(tiles.length, 2)} hl-body`} role="tablist">
          {tiles.map(({ m, c }) => (
            <button type="button" role="tab" key={m} aria-selected={shown === m} className={`st-kpi${shown === m ? " on" : ""}`} onClick={() => setMetric(m)}>
              <small>{t(label(m))}</small>
              <b className="st-v">{show(c!.value)}<span>{UNIT[m]}</span></b>
              <span className={`st-d ${c!.delta === null || c!.delta === 0 || m === "weight" ? "" : (m === "muscle") === (c!.delta > 0) ? "good" : "bad"}`}>
                {c!.delta === null ? t("hl.first") : t("hl.vsLast", { d: `${sign(c!.delta)}${UNIT[m]}` })}
              </span>
            </button>
          ))}
        </div>
      )}

      {rows.filter((r) => r[shown] !== undefined).length > 1 && (
        <Panel title={t("hl.trend", { m: t(label(shown)) })} meta={<small>{UNIT[shown]}</small>}>
          <Trend rows={rows} metric={shown} />
        </Panel>
      )}

      <Panel title={t("body.title")} meta={<button type="button" className="st-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("common.close") : t("hl.add")}</button>}>
        {open && (
          <form className="entry hl-form" onSubmit={add}>
            <DatePicker value={sel} onChange={setSel} />
            {fields(f, setF)}
            <Button variant="primary" type="submit" disabled={!filled(f)}>{t("common.add")}</Button>
          </form>
        )}
        {rows.length === 0 && !open && <p className="muted">{t("body.empty")}</p>}
        {rows.length > 0 && (
          <div className="hl-rows num">
            <div className="hl-r head"><span />{METRICS.map((m) => <b key={m}>{t(label(m))}</b>)}<span /></div>
            {rows.slice(0, 12).map((r) => editId === r.id ? (
              <form className="entry hl-form" key={r.id} onSubmit={save}>
                <DatePicker value={draft.date} onChange={(d) => setDraft({ ...draft, date: d })} />
                {fields(draft, setDraft)}
                <div className="edit-actions">
                  <Button type="button" onClick={() => setEditId(null)}>{t("common.cancel")}</Button>
                  <Button variant="primary" type="submit" disabled={!filled(draft)}>{t("common.save")}</Button>
                </div>
              </form>
            ) : (
              <div className="hl-r" key={r.id}>
                <span>{r.date.slice(0, 4) === sel.slice(0, 4) ? fmt.monthDay(r.date) : fmt.date(r.date)}</span>
                {METRICS.map((m) => <em key={m}>{r[m] !== undefined ? `${show(r[m]!)}${UNIT[m]}` : "-"}</em>)}
                <span className="acts">
                  <IconButton label={t("common.edit")} icon={<Icon name="edit" size={16} />} type="button" onClick={() => { setEditId(r.id); setDraft({ date: r.date, weight: r.weight !== undefined ? show(r.weight) : "", fat: r.fat !== undefined ? show(r.fat) : "", muscle: r.muscle !== undefined ? show(r.muscle) : "" }); }} />
                  <IconButton label={t("common.delete")} icon={<Icon name="close" size={16} />} type="button" onClick={() => del(r.id, r.date)} />
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}
