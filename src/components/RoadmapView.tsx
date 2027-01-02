"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Tabs } from "@achievee/ui";
import type { Tab } from "@/lib/commandBar";
import type { GoalRow } from "@/lib/goals";
import { goalsUrl } from "@/lib/goalsUi";
import { todayStr } from "@/lib/clientTime";
import { mondayOf } from "@/lib/dates";
import {
  AREAS, SPANS, chainOf, nodeOf, onChain, pack, spanShowing, visible, windowOf, yearT,
  type Area, type Node, type NodeId, type RoadItem, type Span,
} from "@/lib/roadmap";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import Icon from "./Icon";
import RoadmapForm, { LinkPick } from "./RoadmapForm";

export type RoadSaving = { id: number; name: string; created: string; due: string; done: boolean; share: number | null; after?: NodeId[] };
export type RoadData = { items: RoadItem[]; savings: RoadSaving[] };

/** One colour per area: soft enough to sit behind white text as a tint, clear enough as a diamond. */
export const AREA_COLOUR: Record<Area, string> = { work: "#8fb8ff", health: "#7fd6a0", money: "#c3a6ff", people: "#ffd27a", me: "#ff9ec4" };

const SPAN_KEY = "rm.span";
const LANE_W = 60, TOP = 46, ROW_H = 38, BAR_H = 30, PAD = 9, FS = 14;
/** The timeline never gets narrower than this; a phone scrolls sideways instead of squeezing labels. */
const MIN_W: Record<Span, number> = { "10y": 760, "5y": 680, year: 760, quarter: 760 };

const monthAfter = (ym: string) => {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};

/** A saving goal on the timeline: from the day it was made to the end of the month it's due, in the money lane. */
const savingNode = (g: RoadSaving): Node => {
  const end = yearT(monthAfter(g.due)), made = yearT(g.created);
  return { id: -g.id, area: "money", title: g.name, after: g.after ?? [], share: g.done ? 1 : g.share, done: g.done, start: Math.min(made, end - 1 / 12), end };
};

let canvas: HTMLCanvasElement | null = null;
/** Pixels a title needs in the timeline's font. */
function textW(s: string, weight = 500) {
  if (typeof document === "undefined") return s.length * FS * 0.62;
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return s.length * FS * 0.62;
  ctx.font = `${weight} ${FS}px ${getComputedStyle(document.body).fontFamily}`;
  return ctx.measureText(s).width;
}

export default function RoadmapView({ onOpen }: { onOpen: (t: Tab) => void }) {
  const { t, fmt } = useI18n();
  const api = useApi<RoadData>("/api/roadmap");
  const today = todayStr(), mon = mondayOf(today);
  const week = useApi<GoalRow[]>(goalsUrl("week", mon));
  const [span, setSpan] = useState<Span>("year");
  const [sel, setSel] = useState<NodeId | null>(null);
  const [form, setForm] = useState<null | { id?: number }>(null);
  const box = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);

  useEffect(() => {
    const v = localStorage.getItem(SPAN_KEY);
    if ((SPANS as readonly string[]).includes(v ?? "")) setSpan(v as Span);
  }, []);
  const pick = (s: Span) => { setSpan(s); localStorage.setItem(SPAN_KEY, s); };
  // a goal just saved or picked from a list may fall outside this view: open it in one that shows it
  const [reveal, setReveal] = useState<NodeId | null>(null);
  const show = (id: NodeId) => { setSel(id); setReveal(id); };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const items = useMemo(() => api.data?.items ?? [], [api.data]);
  const all = useMemo(() => [...items.map(nodeOf), ...(api.data?.savings ?? []).map(savingNode)], [items, api.data]);
  const win = useMemo(() => windowOf(span, today), [span, today]);
  const { shown, links } = useMemo(() => visible(all, win, today), [all, win, today]);
  useEffect(() => {
    if (reveal === null || !all.some((n) => n.id === reveal)) return;
    const s = spanShowing(all, reveal, span, today);
    if (s !== span) setSpan(s); // only for now: the view you chose stays your default
    setReveal(null);
  }, [reveal, all, span, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = useWhen();
  // an area with nothing in this view says what comes next in it, so a goal further off doesn't look lost
  const next = useMemo(() => {
    const m = new Map<Area, Node>();
    for (const a of AREAS) {
      if (shown.some((n) => n.area === a)) continue;
      const later = all.filter((n) => n.area === a && !n.done && n.start >= win.to).sort((p, q) => p.start - q.start)[0];
      if (later) m.set(a, later);
    }
    return m;
  }, [all, shown, win]);

  const W = Math.max(MIN_W[span], boxW - LANE_W);
  const yr = (W - 16) / (win.to - win.from);
  const X = (tt: number) => (Math.max(win.from, Math.min(win.to, tt)) - win.from) * yr;

  const tw = useMemo(() => new Map(shown.map((n) => [n.id, textW(n.title) + (n.share !== null && !n.done ? 40 : 0)])), [shown]);
  const inside = (n: Node) => n.end !== null && X(n.end) - X(n.start) >= (tw.get(n.id) ?? 0) + 24;
  const { row, rows } = pack(shown, X, (n) => (inside(n) ? 0 : (n.end === null ? 0 : X(n.end) - X(n.start)) + 14 + (tw.get(n.id) ?? 0)));
  const laneY = new Map<Area, number>();
  let y = TOP;
  for (const a of AREAS) { laneY.set(a, y); y += (rows.get(a) ?? 1) * ROW_H + 2 * PAD; }
  const H = y + 4;
  const cyOf = (n: Node) => (laneY.get(n.area) ?? 0) + PAD + (row.get(n.id) ?? 0) * ROW_H + ROW_H / 2;

  const chain = useMemo(() => (sel === null ? null : chainOf(all, sel)), [all, sel]);
  const lit = (id: NodeId) => sel === null || id === sel || !!chain?.up.has(id) || !!chain?.down.has(id);
  const nowX = X(yearT(today));

  // a phone starts with today in view (the year and the quarter put it mid-way)
  useEffect(() => {
    const el = scroller.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, nowX - el.clientWidth * 0.25);
  }, [span, nowX]);

  const tickLabel = (k: (typeof win.ticks)[number]) =>
    k.kind === "year" ? String(k.y) : k.kind === "week" ? String(k.d) : fmt.monthShort(`${k.y}-${String(k.m).padStart(2, "0")}`);
  const untilLabel = span === "10y" || span === "5y" ? t("rm.until", { y: win.to - 1 })
    : span === "year" ? String(win.from) : `${fmt.monthShort(today.slice(0, 5) + String(win.ticks[0].m).padStart(2, "0"))} – ${fmt.monthShort(today.slice(0, 5) + String(win.ticks[0].m + 2).padStart(2, "0"))}`;

  const byId = new Map(shown.map((n) => [n.id, n]));
  const arrows: { a: Node; b: Node; hot: boolean }[] = [];
  for (const [ia, ib] of links) {
    const a = byId.get(ia), b = byId.get(ib);
    if (a && b) arrows.push({ a, b, hot: sel !== null && !!chain && onChain(chain, sel, a.id, b.id) });
  }
  arrows.sort((p, q) => Number(p.hot) - Number(q.hot)); // the lit chain is drawn last, over the rest

  const arrowPath = (a: Node, b: Node) => {
    const p = { x1: X(a.start), x2: a.end === null ? X(a.start) : X(a.end), cy: cyOf(a) }, q = { x1: X(b.start) - (b.end === null ? 9 : 3), cy: cyOf(b) };
    if (Math.abs(p.cy - q.cy) < 1) {
      // on one row: start past the source's title when it sits outside the bar, so the line never runs through words
      const out = a.end === null || !inside(a), past = p.x2 + (a.end === null ? 14 : 8) + (tw.get(a.id) ?? 0) + 6;
      const x0 = out && past < q.x1 - 12 ? past : p.x2 + (a.end === null ? 8 : 2);
      return `M${x0} ${p.cy}L${q.x1} ${q.cy}`;
    }
    const down = q.cy > p.cy, sg = down ? 1 : -1, r = 6;
    const ex = Math.max(p.x1 + 4, Math.min(a.end === null ? p.x2 : p.x2 - 10, q.x1 - 12));
    const sy = p.cy + sg * (a.end === null ? 8 : BAR_H / 2);
    return `M${ex} ${sy}L${ex} ${q.cy - sg * r}Q${ex} ${q.cy} ${ex + r} ${q.cy}L${Math.max(q.x1, ex + r + 2)} ${q.cy}`;
  };

  const selected = sel === null ? null : all.find((n) => n.id === sel) ?? null;
  useEffect(() => { if (sel !== null && api.data && !all.some((n) => n.id === sel)) setSel(null); }, [sel, all, api.data]);
  const empty = api.data !== null && all.length === 0;

  return (
    <div className="rm">
      <div className="rm-bar">
        <Tabs variant="segment" label={t("nav.roadmap")} value={span} onChange={pick}
          items={SPANS.map((s) => ({ value: s, label: t(`rm.s.${s}`) }))} />
        <span className="rm-until">{untilLabel}</span>
        <Button variant="primary" size="sm" type="button" className="rm-add" onClick={() => setForm({})}><Icon name="plus" size={16} />{t("rm.add")}</Button>
      </div>

      <div className="rm-box" ref={box}>
        <div className="rm-scroll" ref={scroller}>
          <div className="rm-lanes" style={{ height: H }} aria-hidden="true">
            {AREAS.map((a) => <span key={a} style={{ top: laneY.get(a), height: (rows.get(a) ?? 1) * ROW_H + 2 * PAD }}>{t(`rm.a.${a}`)}</span>)}
          </div>
          <svg className="rm-tl" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={t("nav.roadmap")}>
            <defs>
              <marker id="rm-ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className="rm-ah" /></marker>
              <marker id="rm-ahp" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className="rm-ah hot" /></marker>
              <linearGradient id="rm-fade" x1="0" x2="1"><stop offset="0" stopColor="var(--bg)" stopOpacity="0" /><stop offset="1" stopColor="var(--bg)" /></linearGradient>
            </defs>
            {win.week && <g className="rm-week"><rect x={X(win.week[0])} y={TOP - 8} width={X(win.week[1]) - X(win.week[0])} height={H - TOP + 8} /><text x={X(win.week[0]) + 4} y={H - 6}>{t("rm.week")}</text></g>}
            {win.ticks.map((k) => (
              <g key={k.t} className={k.major ? "rm-tick" : "rm-tick minor"}>
                <line x1={X(k.t)} y1={TOP - 8} x2={X(k.t)} y2={H} />
                <text x={X(k.t) + 6} y={TOP - 16}>{tickLabel(k)}</text>
              </g>
            ))}
            {AREAS.map((a) => <line key={a} className="rm-lane" x1={0} x2={W} y1={(laneY.get(a) ?? 0) + (rows.get(a) ?? 1) * ROW_H + 2 * PAD} y2={(laneY.get(a) ?? 0) + (rows.get(a) ?? 1) * ROW_H + 2 * PAD} />)}
            {nowX >= 0 && nowX < W && <g className="rm-now"><line x1={nowX} x2={nowX} y1={TOP - 30} y2={H} /><text x={nowX + 6} y={TOP - 32}>{t("rm.now")}</text></g>}

            {[...next].map(([a, n]) => {
              const label = `${t("rm.later", { title: n.title, when: when(n, items, api.data?.savings ?? [], true) })} →`;
              const x = nowX >= 0 && nowX < 160 ? nowX + 10 : 12, top = (laneY.get(a) ?? 0) + PAD;
              return (
                <g key={`next-${a}`} className="rm-next" role="button" tabIndex={0} aria-label={label}
                  onClick={() => show(n.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(n.id); } }}>
                  {/* the whole row is the target, not just the 13px line of text */}
                  <rect x={x - 8} y={top - 3} width={textW(label, 400) * 13 / FS + 16} height={ROW_H + 6} rx={8} />
                  <text x={x} y={top + ROW_H / 2 + FS * 0.34}>{label}</text>
                </g>
              );
            })}

            {arrows.map(({ a, b, hot }) => (
              <path key={`${a.id}>${b.id}`} d={arrowPath(a, b)} className={hot ? "rm-link hot" : "rm-link"} markerEnd={`url(#${hot ? "rm-ahp" : "rm-ah"})`} />
            ))}

            {shown.map((n) => {
              const c = AREA_COLOUR[n.area], cy = cyOf(n), on = n.id === sel, w = tw.get(n.id) ?? 0;
              const pct = n.share !== null && !n.done ? <tspan className="rm-pct">{`  ${t("rm.pct", { p: Math.round(n.share * 100) })}`}</tspan> : null;
              const props = {
                className: `rm-node${lit(n.id) ? "" : " dim"}${on ? " on" : ""}${n.done ? " done" : ""}`, role: "button", tabIndex: 0, "aria-pressed": on, "aria-label": n.title,
                onClick: () => setSel(on ? null : n.id),
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(on ? null : n.id); } },
              };
              if (n.end === null) {
                const x = X(n.start), flip = x + 14 + w > W;
                return (
                  <g key={n.id} {...props}>
                    <rect x={x - 6} y={cy - 6} width={12} height={12} rx={2} transform={`rotate(45 ${x} ${cy})`} fill={c} className="rm-dia" />
                    <text className="out" x={flip ? x - 14 : x + 14} y={cy + 5} textAnchor={flip ? "end" : "start"}>{n.title}</text>
                  </g>
                );
              }
              const x1 = X(n.start), x2 = Math.max(X(n.end), x1 + 6), bw = x2 - x1, inBar = inside(n), flip = !inBar && x2 + 8 + w > W;
              return (
                <g key={n.id} {...props}>
                  <rect x={x1} y={cy - BAR_H / 2} width={bw} height={BAR_H} rx={8} className="rm-bar-base" />
                  <rect x={x1} y={cy - BAR_H / 2} width={bw} height={BAR_H} rx={8} fill={c} fillOpacity={0.16} className="rm-bar-bg" />
                  {n.share !== null && n.share > 0 && <rect x={x1} y={cy - BAR_H / 2} width={Math.max(8, bw * n.share)} height={BAR_H} rx={8} fill={c} fillOpacity={0.36} />}
                  {n.start >= win.from && <rect x={x1} y={cy - BAR_H / 2} width={3} height={BAR_H} rx={1.5} fill={c} />}
                  {n.end > win.to && <rect x={x2 - 60} y={cy - BAR_H / 2} width={60} height={BAR_H} fill="url(#rm-fade)" />}
                  <text className={inBar ? undefined : "out"} x={inBar ? Math.max(x1, 0) + 12 : flip ? x1 - 8 : x2 + 8} y={cy + FS * 0.34} textAnchor={flip ? "end" : "start"}>{n.title}{pct}</text>
                </g>
              );
            })}
          </svg>
        </div>
        {empty && (
          <div className="rm-empty">
            <p><b>{t("rm.empty")}</b></p>
            <p>{t("rm.emptySub")}</p>
          </div>
        )}
      </div>

      {selected && <Detail node={selected} all={all} items={items} savings={api.data?.savings ?? []} week={(week.data ?? []).filter((g) => g.road === selected.id)}
        onClose={() => setSel(null)} onEdit={() => setForm({ id: selected.id })} onOpen={onOpen} onPick={show}
        onDone={async (done) => { await fetch("/api/roadmap", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id, done }) }); await api.reload(); }}
        onBefore={async (after) => {
          // a saving goal keeps only its arrows here; a roadmap goal is sent whole with the new ones
          const it = items.find((i) => i.id === selected.id);
          const body = selected.id < 0 ? { saving: -selected.id, after } : it && { id: it.id, title: it.title, area: it.area, start: it.start, end: it.end, prec: it.prec, after };
          if (!body) return false;
          const ok = (await fetch("/api/roadmap", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null))?.ok ?? false;
          if (ok) await api.reload();
          return ok;
        }}
        onNext={async (ids) => {
          const ok = (await fetch("/api/roadmap", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ next: selected.id, targets: ids }) }).catch(() => null))?.ok ?? false;
          if (ok) await api.reload();
          return ok;
        }} />}

      {form && <RoadmapForm id={form.id} items={items} savings={api.data?.savings ?? []} all={all}
        onClose={() => setForm(null)}
        onSaved={async (id) => { setForm(null); await api.reload(); if (id) show(id); }}
        onDeleted={async () => { setForm(null); setSel(null); await api.reload(); }} />}
    </div>
  );
}

/**
 * How a goal's dates read, as exact as they were written: "around 2030", "Jun 2030", "14 Jun 2030", or a span of those.
 * `short` (lists) leaves out this year, and the end's year when it matches the start's.
 */
export function useWhen() {
  const { t, fmt } = useI18n();
  const thisYear = todayStr().slice(0, 4);
  const one = (ymd: string, prec: RoadItem["prec"], alone: boolean, noYear: boolean) =>
    prec === "year" ? (alone ? t("rm.around", { y: ymd.slice(0, 4) }) : ymd.slice(0, 4))
      : prec === "month" ? (noYear ? fmt.monthShort(ymd.slice(0, 7)) : fmt.monthYear(ymd.slice(0, 7)))
      : noYear ? fmt.monthDay(ymd) : fmt.date(ymd);
  return (n: Node, items: RoadItem[], savings: RoadSaving[], short = false) => {
    if (n.id < 0) { const g = savings.find((s) => -s.id === n.id); return g ? `– ${short && g.due.startsWith(thisYear) ? fmt.monthShort(g.due) : fmt.monthYear(g.due)}` : ""; }
    const r = items.find((i) => i.id === n.id);
    if (!r) return "";
    const y1 = r.start.slice(0, 4), drop1 = short && y1 === thisYear;
    if (!r.end) return one(r.start, r.prec, true, drop1);
    const a = one(r.start, r.prec, false, drop1), b = one(r.end, r.prec, false, drop1 || r.end.slice(0, 4) === y1);
    return a === b ? a : `${a} – ${b}`;
  };
}

function Detail({ node, all, items, savings, week, onClose, onEdit, onDone, onOpen, onPick, onBefore, onNext }: {
  node: Node; all: Node[]; items: RoadItem[]; savings: RoadSaving[]; week: GoalRow[];
  onClose: () => void; onEdit: () => void; onDone: (done: boolean) => Promise<void>; onOpen: (t: Tab) => void; onPick: (id: NodeId) => void;
  onBefore: (after: NodeId[]) => Promise<boolean>; onNext: (ids: NodeId[]) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const when = useWhen();
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<"before" | "next" | null>(null);
  const before = node.after.map((id) => all.find((n) => n.id === id)).filter((n): n is Node => !!n).sort((a, b) => a.start - b.start);
  const next = all.filter((n) => n.after.includes(node.id)).sort((a, b) => a.start - b.start);
  const saving = node.id < 0;
  const list = (ns: Node[]) => ns.length === 0 ? <p className="rm-none">{t("rm.none")}</p> : (
    <ul>{ns.map((n) => <li key={n.id}><button type="button" onClick={() => onPick(n.id)}>{n.title}</button><small>{when(n, items, savings, true)}</small></li>)}</ul>
  );
  return (
    <section className="rm-detail" aria-label={node.title}>
      <div className="rm-d-main">
        <h2>{node.title}</h2>
        <p className="rm-when">
          {t(`rm.a.${node.area}`)} · {when(node, items, savings)}
          {saving && node.share !== null && !node.done && <> · {t("rm.pct", { p: Math.round(node.share * 100) })}</>}
          {node.done && <> · <span className="rm-reached">{t("rm.reached")}</span></>}
        </p>
        <div className="rm-d-acts">
          {saving ? (
            <><span className="rm-note">{t("rm.savingNote")}</span><button type="button" className="rm-link-btn" onClick={() => onOpen("expense")}>{t("rm.openMoney")}</button></>
          ) : (
            <>
              <button type="button" className="rm-link-btn" onClick={onEdit}>{t("rm.edit")}</button>
              <button type="button" className="rm-link-btn quiet" disabled={busy} onClick={async () => { setBusy(true); await onDone(!node.done); setBusy(false); }}>
                {node.done ? t("rm.markUndone") : t("rm.markDone")}
              </button>
            </>
          )}
        </div>
        <button type="button" className="rm-x" aria-label={t("common.close")} onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      <div>
        <div className="rm-h3row">
          <h3>{t("rm.before")}</h3>
          {all.length > 1 && <button type="button" className="rm-h3btn" onClick={() => setPicking("before")}>{t(before.length ? "rm.changeBefore" : "rm.pickBefore")}</button>}
        </div>
        {list(before)}
      </div>
      <div>
        <div className="rm-h3row">
          <h3>{t("rm.next")}</h3>
          {all.length > 1 && <button type="button" className="rm-h3btn" onClick={() => setPicking("next")}>{t(next.length ? "rm.changeBefore" : "rm.pickBefore")}</button>}
        </div>
        {list(next)}
      </div>
      {picking && <LinkPick node={node} all={all} mode={picking} onClose={() => setPicking(null)} onSave={picking === "before" ? onBefore : onNext} />}
      <div>
        <h3>{t("rm.doing")}</h3>
        {week.length === 0 ? <p className="rm-none">{t("rm.noWeek")}</p> : (
          <ul>{week.map((g) => <li key={g.id} className={g.done ? "done" : ""}>{g.text}{g.done && <small>{t("rm.reached")}</small>}</li>)}</ul>
        )}
      </div>
    </section>
  );
}
