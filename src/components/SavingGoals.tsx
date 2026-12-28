"use client";
import { Fragment, useState, type ReactNode } from "react";
import { addDays } from "@/lib/dates";
import type { Key } from "@/lib/i18n";
import {
  GOAL_TIERS, calmLoss, etaTooFar, goalPace, goalTotals, nextGoal, roughly, timelineAt, timelineSpan,
  type GoalSums, type GoalTier, type GoalTotals, type MoneyGoalRow,
} from "@/lib/moneyGoals";
import { todayStr } from "@/lib/clientTime";
import { Button, Field, Select } from "@achievee/ui";
import { useI18n } from "./I18n";
import { askConfirm } from "./Confirm";
import { invalidate, useApi } from "./useApi";
import { Kpi, Panel } from "./Dash";

export type GoalsData = {
  period: { from: string; to: string }; goals: (MoneyGoalRow & { sums: GoalSums })[]; loose: number; defaultGoal: number;
  /** this period's savings by the set of goals they went to; money counted toward more than one goal, beyond the first */
  sets?: { goals: number[]; current: number }[]; shared?: { saving: number; invest: number };
};
type Goal = MoneyGoalRow & { sums: GoalSums; t: GoalTotals; reached: boolean };

const MARK = "\u0001";
const TIER_COLOR: Record<GoalTier, string> = { short: "var(--c3)", mid: "var(--c6)", long: "var(--c5)" };
const SHADES = [1, 0.62, 0.42];
const send = (url: string, method: string, body?: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const digits = (s: string) => Number(s.replace(/[^\d]/g, ""));
export const goalsUrl = (sel: string, startDay: number) => `/api/money/goals?anchor=${sel}&startDay=${startDay}`;

/** The Korean particle for "to <goal>": 으로 after a closed syllable (but not ㄹ), else 로. */
const ro = (name: string) => {
  const c = name.trim().slice(-1).charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 && c % 28 !== 8 ? "으로" : "로";
};

/** A goal's colour: its stretch's colour, lighter for each later goal in the same stretch. */
function colorsOf(goals: readonly MoneyGoalRow[]) {
  const out = new Map<number, { color: string; shade: number }>();
  for (const tier of GOAL_TIERS) goals.filter((g) => g.tier === tier).forEach((g, i) => out.set(g.id, { color: TIER_COLOR[tier], shade: SHADES[Math.min(i, SHADES.length - 1)] }));
  return out;
}

type Draft = { name: string; tier: GoalTier; target: string; due: string; baseSaving: string; baseInvest: string };
const EMPTY: Draft = { name: "", tier: "short", target: "", due: "", baseSaving: "", baseInvest: "" };

/**
 * Saving goals in three stretches (short, mid, long): how far each one is, how much a month gets it there,
 * when it lands at the current pace, where the money sits, and a finished goal's monthly money carried on to the next.
 */
export default function SavingGoals({ sel, startDay }: { sel: string; startDay: number }) {
  const { t, fmt } = useI18n();
  const { data, reload } = useApi<GoalsData>(goalsUrl(sel, startDay));
  const [form, setForm] = useState<{ id: number | null; d: Draft } | null>(null);
  const [valueFor, setValueFor] = useState<{ id: number; v: string } | null>(null);
  const [showDone, setShowDone] = useState(false);
  if (!data) return null;

  const ym = todayStr().slice(0, 7);
  const money = fmt.money;
  // bold: the numbers that matter; plain: the rest
  const rich = (key: Key, bold: Record<string, string | number>, plain: Record<string, string | number> = {}): ReactNode => {
    const parts = t(key, { ...plain, ...Object.fromEntries(Object.keys(bold).map((k) => [k, `${MARK}${k}${MARK}`])) }).split(MARK);
    return parts.map((p, i) => (i % 2 ? <b key={i}>{bold[p]}</b> : <Fragment key={i}>{p}</Fragment>));
  };
  const goals: Goal[] = data.goals.map((g) => { const tt = goalTotals(g, g.sums); return { ...g, t: tt, reached: tt.reached }; });
  const active = goals.filter((g) => !g.done), done = goals.filter((g) => g.done);
  const colors = colorsOf(active);
  const paint = (id: number) => { const c = colors.get(id); return c ? { background: c.color, opacity: c.shade } : { background: "var(--fg-3)" }; };
  // a row filed under two goals counts toward each, but only once in totals across goals
  const shared = data.shared ?? { saving: 0, invest: 0 };
  const deposits = goals.reduce((x, g) => x + g.t.deposit, 0) - shared.saving;
  const values = goals.reduce((x, g) => x + g.t.value, 0) - shared.invest;
  const all = deposits + values;
  const periodMonth = fmt.month(addDays(data.period.to, -1).slice(0, 7));

  const after = () => { void reload(); invalidate("/api/savings"); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.d.name.trim()) return;
    const d = form.d;
    const body = { name: d.name, tier: d.tier, target: digits(d.target), due: d.due, baseSaving: digits(d.baseSaving), baseInvest: digits(d.baseInvest) };
    const old = form.id === null ? null : goals.find((g) => g.id === form.id);
    const r = form.id === null ? await send("/api/money/goals", "POST", { ...body, investValue: null })
      : await send("/api/money/goals", "PATCH", { id: form.id, ...body, investValue: old?.investValue ?? null });
    if (r.ok) { setForm(null); after(); }
  };
  const remove = async (g: Goal) => {
    if (!(await askConfirm({ title: t("mg.delete"), detail: `${g.name} · ${t("mg.deleteDetail")}` }))) return;
    const r = await send(`/api/money/goals?id=${g.id}`, "DELETE");
    if (r.ok) { setForm(null); after(); }
  };
  const patch = async (body: unknown) => { const r = await send("/api/money/goals", "PATCH", body); if (r.ok) after(); };
  const saveValue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valueFor) return;
    await patch({ id: valueFor.id, value: valueFor.v.trim() === "" ? null : digits(valueFor.v) });
    setValueFor(null);
  };
  const edit = (g: Goal) => setForm({ id: g.id, d: { name: g.name, tier: g.tier, target: g.target ? String(g.target) : "", due: g.due, baseSaving: g.baseSaving ? String(g.baseSaving) : "", baseInvest: g.baseInvest ? String(g.baseInvest) : "" } });

  const goalForm = (
    <form className="panel entry mg-form" onSubmit={save}>
      <Field className="wide" placeholder={t("mg.namePh")} aria-label={t("mg.name")} value={form?.d.name ?? ""} maxLength={40} autoFocus
        onChange={(e) => form && setForm({ ...form, d: { ...form.d, name: e.target.value } })} />
      <Select value={form?.d.tier ?? "short"} aria-label={t("mg.tier")} onChange={(e) => form && setForm({ ...form, d: { ...form.d, tier: e.target.value as GoalTier } })}>
        {GOAL_TIERS.map((k) => <option key={k} value={k}>{t(`mg.t.${k}` as Key)}</option>)}
      </Select>
      <Field type="month" aria-label={t("mg.dueLbl")} value={form?.d.due ?? ""} onChange={(e) => form && setForm({ ...form, d: { ...form.d, due: e.target.value } })} />
      <Field className="wide" inputMode="numeric" placeholder={t("mg.targetPh")} aria-label={t("mg.target")} value={form?.d.target ?? ""}
        onChange={(e) => form && setForm({ ...form, d: { ...form.d, target: e.target.value } })} />
      <Field inputMode="numeric" placeholder={t("mg.baseSaving")} aria-label={t("mg.baseSaving")} value={form?.d.baseSaving ?? ""}
        onChange={(e) => form && setForm({ ...form, d: { ...form.d, baseSaving: e.target.value } })} />
      <Field inputMode="numeric" placeholder={t("mg.baseInvest")} aria-label={t("mg.baseInvest")} value={form?.d.baseInvest ?? ""}
        onChange={(e) => form && setForm({ ...form, d: { ...form.d, baseInvest: e.target.value } })} />
      <div className="edit-actions">
        <Button onClick={() => setForm(null)}>{t("common.cancel")}</Button>
        <Button type="submit" variant="primary">{t("common.save")}</Button>
      </div>
      {form?.id != null && <button type="button" className="mg-link mg-del" onClick={() => { const g = goals.find((x) => x.id === form.id); if (g) void remove(g); }}>{t("mg.delete")}</button>}
    </form>
  );

  // how the goal is going, in one or two plain sentences
  const say = (g: Goal): ReactNode => {
    const p = goalPace(g, g.t, g.sums, ym);
    switch (p.kind) {
      case "reached": return null;
      case "open": return p.monthly > 0 ? t("mg.open", { m: money(roughly(p.monthly)) }) : t("mg.openNone");
      case "late": return t("mg.late", { m: money(g.target - g.t.total) });
      case "plan": {
        if (p.months === 0) return t("mg.thisMonth", { m: money(p.left) });
        if (p.months !== null && p.need !== null) {
          const need = money(roughly(p.need, true)), pace = money(roughly(p.monthly));
          if (p.onTime === false && p.eta && !etaTooFar(p.eta, g.due)) return rich("mg.behind", { need, eta: fmt.monthYear(p.eta) }, { pace });
          if (p.onTime === false) return rich("mg.behindFar", { need }, { pace });
          return rich(p.onTime ? "mg.onTime" : "mg.needOnly", { need }, { n: p.months });
        }
        return p.eta && !etaTooFar(p.eta, "") ? rich("mg.eta", { eta: fmt.monthYear(p.eta) }) : t("mg.noPace");
      }
    }
  };

  const card = (g: Goal) => {
    if (form?.id === g.id) return <Fragment key={g.id}>{goalForm}</Fragment>;
    const tt = g.t, c = colors.get(g.id);
    const pace = goalPace(g, tt, g.sums, ym);
    const next = g.reached ? nextGoal(goals, g) : null;
    const monthly = g.sums.recent > 0 ? Math.round(g.sums.recent / 3) : g.sums.current;
    const pctLoss = tt.principal > 0 ? Math.round((-tt.gain / tt.principal) * 1000) / 10 : 0;
    return (
      <div className={`mg-goal num${g.reached ? " reached" : ""}`} key={g.id}>
        <div className="mg-g-top">
          <b>{g.name}</b>
          <span>{g.reached ? t("mg.reached") : g.due ? t("mg.due", { d: fmt.monthYear(g.due) }) : t("mg.noDue")}</span>
        </div>
        <div className="mg-amt"><strong>{money(tt.total)}</strong>{g.target > 0 && <span>/ {money(g.target)}</span>}</div>
        {g.target > 0 && (
          <div className="mg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((tt.share ?? 0) * 100)}>
            <i style={{ width: `${Math.min(100, (tt.deposit / g.target) * 100)}%`, background: c?.color, opacity: c?.shade }} />
            {tt.value > 0 && <i style={{ width: `${Math.max(0, Math.min(100 - (tt.deposit / g.target) * 100, (tt.value / g.target) * 100))}%`, background: c?.color, opacity: (c?.shade ?? 1) * 0.55 }} />}
          </div>
        )}
        {pace.kind !== "reached" && <p className="mg-say">{say(g)}</p>}
        {tt.principal > 0 && (
          <div className="mg-where">
            {tt.deposit > 0 && <><span>{t("mg.deposit")}</span><em /><b>{money(tt.deposit)}</b></>}
            <span>{t("mg.invest", { m: money(tt.principal) })}</span>
            <em className={tt.gain > 0 ? "up" : tt.gain < 0 ? "down" : ""}>{tt.gain === 0 ? "" : `${tt.gain > 0 ? "+" : "−"}${money(Math.abs(tt.gain))}`}</em>
            <b>{money(tt.value)}</b>
          </div>
        )}
        {calmLoss(g, tt) && <p className="mg-calm">{t("mg.calm", { p: pctLoss })}</p>}
        {valueFor?.id === g.id && (
          <form className="mg-value" onSubmit={saveValue}>
            <Field inputMode="numeric" autoFocus placeholder={t("mg.valuePh")} aria-label={t("mg.valuePh")} value={valueFor.v} onChange={(e) => setValueFor({ id: g.id, v: e.target.value })} />
            <Button onClick={() => setValueFor(null)}>{t("common.cancel")}</Button>
            <Button type="submit" variant="primary">{t("common.save")}</Button>
          </form>
        )}
        {g.reached && (
          <div className="mg-roll">
            <span>{monthly > 0 ? t("mg.roll", { m: money(roughly(monthly)) }) : t("mg.rollNone")}</span>
          </div>
        )}
        <div className="mg-acts">
          {g.reached && (next
            ? <button type="button" className="go" onClick={() => patch({ id: g.id, carry: next.id })}>{t("mg.carry", { g: next.name, ro: ro(next.name) })}</button>
            : <button type="button" className="go" onClick={() => patch({ id: g.id, done: true })}>{t("mg.archive")}</button>)}
          {tt.principal > 0 && valueFor?.id !== g.id && <button type="button" onClick={() => setValueFor({ id: g.id, v: g.investValue === null ? "" : String(g.investValue) })}>{t("mg.value")}</button>}
          <button type="button" onClick={() => edit(g)}>{t("common.edit")}</button>
        </div>
      </div>
    );
  };

  // this period's savings by goal
  // (money that went to several goals at once is one share, named after all of them, so nothing is counted twice)
  const nameOf = (id: number) => goals.find((g) => g.id === id)?.name ?? "";
  const order = new Map([...active, ...done].map((g, i) => [g.id, i]));
  const split: { id: number | null; ids: number[]; name: string; v: number }[] = (data.sets
    ?? goals.filter((g) => g.sums.current > 0).map((g) => ({ goals: [g.id], current: g.sums.current })))
    .map((x) => ({ ids: [...x.goals].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99)), v: x.current }))
    .sort((a, b) => (order.get(a.ids[0]) ?? 99) - (order.get(b.ids[0]) ?? 99) || a.ids.length - b.ids.length)
    .map((x) => ({ id: x.ids[0], ids: x.ids, name: x.ids.map(nameOf).join(" + "), v: x.v }));
  if (data.loose > 0) split.push({ id: null, ids: [], name: t("mg.loose"), v: data.loose });
  // a shared share: the goals' colours in stripes
  const paintAll = (ids: number[]) => ids.length < 2 ? paint(ids[0]) : {
    background: `repeating-linear-gradient(135deg, ${ids.map((id, i) => { const c = colors.get(id)?.color ?? "var(--fg-3)"; return `${c} ${i * 6}px ${(i + 1) * 6}px`; }).join(", ")})`,
  };
  const splitSum = split.reduce((s, x) => s + x.v, 0);

  // the timeline: goals with a date, from now to their date, filled as far as they are
  const dated = active.filter((g) => g.due && g.target > 0);
  const span = timelineSpan(ym, dated.map((g) => g.due));
  const short = span.ticks.length > 6;

  return (
    <section className="mg st">
      <div className="st-sech">
        <h2>{t("mg.title")}</h2>
        {form?.id !== null && <button type="button" className="st-btn" onClick={() => setForm({ id: null, d: EMPTY })}>{t("mg.add")}</button>}
      </div>
      {goals.length === 0 ? <p className="st-lead">{t("mg.empty")}</p> : (
        <p className="st-lead mg-lead">
          {rich("mg.lead", { m: money(all) })}{" "}
          {splitSum > 0 ? rich("mg.leadSplit", { m: money(splitSum) }, { mo: periodMonth }) : t("mg.leadNone", { mo: periodMonth })}
        </p>
      )}
      {form?.id === null && goalForm}

      {goals.length > 0 && (
        <div className="st-kpis num n3">
          <Kpi label={t("mg.k.total")} value={money(all)} sub={t("mg.k.totalSub", { a: money(deposits), b: money(values) })} />
          <Kpi label={t("mg.k.month", { mo: periodMonth })} value={money(splitSum)} sub={data.loose > 0 ? t("mg.k.looseSub", { m: money(data.loose) }) : undefined} />
          <Kpi label={t("mg.k.active")} value={<>{active.length}<span>{t("mg.k.activeUnit")}</span></>}
            sub={t("mg.k.activeSub", { a: active.filter((g) => g.tier === "short").length, b: active.filter((g) => g.tier === "mid").length, c: active.filter((g) => g.tier === "long").length })} />
        </div>
      )}

      {(splitSum > 0 || dated.length > 0) && (
        <div className="st-grid2">
          {splitSum > 0 && (
            <Panel title={t("mg.splitTitle", { mo: periodMonth })}>
              <div className="mg-split" role="img" aria-label={split.map((s) => `${s.name} ${money(s.v)}`).join(", ")}>
                {split.map((s) => <i key={s.ids.join("+") || "loose"} style={{ flexGrow: s.v, ...(s.id === null ? { background: "var(--mc-left)" } : paintAll(s.ids)) }} />)}
              </div>
              <div className="mc-legend one num">
                {split.map((s) => <div className="mc-lg" key={s.ids.join("+") || "loose"}><s style={s.id === null ? { background: "var(--mc-left)" } : paintAll(s.ids)} /><span>{s.name}</span><em>{money(s.v)}<small>{Math.round((s.v / splitSum) * 100)}%</small></em></div>)}
              </div>
            </Panel>
          )}
          {dated.length > 0 && (
            <Panel title={t("mg.tlTitle")}>
              <div className="mg-tl" aria-hidden="true">
                <div className="mg-tl-axis num">
                  {span.ticks.map((k) => <span key={k.year} style={{ left: `${k.at * 100}%` }}>{short ? `’${String(k.year).slice(2)}` : k.year}</span>)}
                </div>
                <div className="mg-tl-body">
                  <i className="mg-tl-now"><em>{t("mg.now")}</em></i>
                  {dated.map((g) => {
                    const w = Math.max(0.02, timelineAt(span, g.due)), c = colors.get(g.id);
                    return (
                      <div className="mg-tl-row" key={g.id}>
                        <span>{g.name}</span>
                        <div className="mg-tl-track">
                          <div className="mg-tl-bar" style={{ width: `${w * 100}%` }}>
                            <i style={{ width: `${(g.t.share ?? 0) * 100}%`, background: c?.color, opacity: c?.shade }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      {GOAL_TIERS.map((tier) => {
        const list = active.filter((g) => g.tier === tier);
        if (!list.length) return null;
        return (
          <Panel className="mg-tier" key={tier} title={t(`mg.t.${tier}` as Key)} meta={<small>{t(`mg.ts.${tier}` as Key)}</small>}>
            {list.map(card)}
          </Panel>
        );
      })}

      {done.length > 0 && (
        <div className="mg-done">
          <button type="button" className="mg-link quiet" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{t("mg.doneList", { n: done.length })}</button>
          {showDone && done.map((g) => (
            <div className="mg-done-r num" key={g.id}>
              <span>{g.name}</span><b>{money(g.t.total)}</b>
              <button type="button" className="mg-link quiet" onClick={() => patch({ id: g.id, done: false })}>{t("mg.restore")}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
