"use client";
import { Fragment, type ReactNode } from "react";
import { addDays } from "@/lib/dates";
import { categoryOf, type Key } from "@/lib/i18n";
import type { PeriodMoney } from "@/lib/moneyTrend";
import type { FixedLine, Missing, Recurring } from "@/lib/monthCheck";
import { todayStr } from "@/lib/clientTime";
import { roughly } from "@/lib/moneyGoals";
import { useI18n } from "./I18n";
import { invalidate, useApi } from "./useApi";
import { Kpi, Panel } from "./Dash";

type Check = { period: { from: string; to: string }; periods: PeriodMoney[]; recurring: Recurring[]; missing: Missing[]; fixed: FixedLine[] };
const MARK = "\u0001";
export const MONEY_COLORS = { fixed: "var(--c6)", need: "var(--c3)", waste: "var(--c1)", saved: "var(--c5)", left: "var(--mc-left)" };
const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The pieces a period's income went to, in the order they are drawn. `base`: what 100% is (income, or more when more went out). */
export function flowOf(p: PeriodMoney) {
  const need = p.variable - p.waste, out = p.fixed + p.variable + p.saved;
  const left = Math.max(0, p.income - out), base = Math.max(p.income, out);
  return { base, parts: [["fixed", p.fixed], ["need", need], ["waste", p.waste], ["saved", p.saved], ["left", left]] as [keyof typeof MONEY_COLORS, number][] };
}

/**
 * The month check: where this pay period's money went, the last four periods side by side,
 * costs whose fixed/variable filing looks off (with a one-tap fix), and this period's fixed costs against last period's.
 */
export default function MonthCheck({ sel, startDay }: { sel: string; startDay: number }) {
  const { t, fmt } = useI18n();
  const today = todayStr();
  const url = `/api/money/check?anchor=${sel}&startDay=${startDay}&today=${today}`;
  const { data, reload } = useApi<Check>(url);
  if (!data) return null;
  const { periods, period, recurring, missing, fixed } = data;
  const cur = periods[periods.length - 1], prev = periods.slice(0, -1);
  const ongoing = today >= period.from && today < period.to;
  const monthOf = (p: { to: string }) => addDays(p.to, -1).slice(0, 7);
  const money = fmt.money;

  // bold: the amounts; plain: the rest
  const rich = (key: Key, bold: Record<string, string | number>, plain: Record<string, string | number> = {}): ReactNode => {
    const parts = t(key, { ...plain, ...Object.fromEntries(Object.keys(bold).map((k) => [k, `${MARK}${k}${MARK}`])) }).split(MARK);
    return parts.map((p, i) => (i % 2 ? <b key={i}>{bold[p]}</b> : <Fragment key={i}>{p}</Fragment>));
  };
  const has = (p: PeriodMoney) => p.income + p.fixed + p.variable + p.saved > 0;
  if (!periods.some(has)) return <section className="mc st"><div className="st-sech"><h2>{t("mc.title", { m: fmt.month(monthOf(period)) })}</h2></div><p className="st-lead">{t("mc.empty")}</p></section>;

  // the lead: where the income went, then gentle comparisons (an unfinished period is not called "less" or "down")
  const lead: ReactNode[] = [];
  const out = cur.fixed + cur.variable;
  if (cur.income > 0) lead.push(<Fragment key="a">{rich("mc.lead", { inc: money(cur.income), saved: money(cur.saved) }, { d: fmt.monthDay(period.from) })}</Fragment>);
  else lead.push(<Fragment key="a">{t("mc.leadNoInc", { d: fmt.monthDay(period.from), out: money(out) })}</Fragment>);
  const history = prev.filter(has);
  if (history.length && cur.income > 0) {
    const avg = history.reduce((s, p) => s + p.saved, 0) / history.length, diff = roughly(cur.saved - avg);
    if (Math.abs(diff) <= Math.max(avg * 0.05, 1)) lead.push(" ", t("mc.same"));
    else if (diff > 0) lead.push(" ", t("mc.more", { m: money(diff) }));
    else if (!ongoing) lead.push(" ", t("mc.less", { m: money(-diff) }));
  }
  const last = prev[prev.length - 1];
  if (last && has(last) && cur.waste !== last.waste && (cur.waste > last.waste || !ongoing)) lead.push(" ", t(cur.waste < last.waste ? "mc.wasteDown" : "mc.wasteUp", { m: money(cur.waste) }));
  if (cur.income > 0 && out + cur.saved > cur.income) lead.push(" ", t("mc.over", { m: money(out + cur.saved - cur.income) }));

  const flow = flowOf(cur);
  const pct = (v: number) => `${Math.round((v / (cur.income || flow.base)) * 100)}%`;
  const names: Record<keyof typeof MONEY_COLORS, Key> = { fixed: "mc.fixed", need: "mc.need", waste: "mc.waste", saved: "mc.saved", left: "mc.left" };

  const after = () => { void reload(); invalidate("/api/expenses"); invalidate("/api/trends"); };
  const act = async (body: unknown) => { const r = await send("/api/money/check", "POST", body); if (r.ok) after(); };
  const logMissing = async (m: Missing) => {
    const r = await send("/api/expenses", "POST", { date: m.date, category: "fixed", memo: m.memo, amount: m.amount, need: true });
    if (r.ok) after();
  };
  const fixedSum = fixed.reduce((s, f) => s + f.amount, 0);

  const vsPrev = (v: number) => (last && has(last) ? t("st.prev", { v: money(v) }) : undefined);
  const lastParts = last ? Object.fromEntries(flowOf(last).parts) : null;
  const checks = recurring.length + missing.length;

  return (
    <section className="mc st">
      <div className="st-sech"><h2>{t("mc.title", { m: fmt.month(monthOf(period)) })}</h2></div>
      <p className="st-lead mc-lead">{lead}</p>

      <div className="st-kpis num n5">
        <Kpi label={t("mc.income")} value={money(cur.income)} sub={last && vsPrev(last.income)} />
        {flow.parts.filter(([k]) => k !== "left").map(([k, v]) => (
          <Kpi key={k} label={<><s className="mc-key" style={{ background: MONEY_COLORS[k] }} />{t(names[k])}</>} value={money(v)}
            sub={cur.income > 0 ? `${pct(v)}${lastParts ? `, ${vsPrev(lastParts[k] ?? 0) ?? ""}` : ""}`.replace(/, $/, "") : vsPrev(lastParts?.[k] ?? 0)} />
        ))}
      </div>

      <Panel title={t("mc.where")} meta={<small>{t("mc.whereSub")}</small>}>
        <div className="mc-flow" role="img" aria-label={flow.parts.filter(([, v]) => v > 0).map(([k, v]) => `${t(names[k])} ${money(v)}`).join(", ")}>
          {flow.parts.map(([k, v]) => v > 0 && <i key={k} style={{ flexGrow: v, background: MONEY_COLORS[k] }} />)}
        </div>
        <div className="mc-legend num">
          {flow.parts.filter(([k, v]) => v > 0 || k !== "left").map(([k, v]) => (
            <div className="mc-lg" key={k}><s style={{ background: MONEY_COLORS[k] }} /><span>{t(names[k])}</span><em>{money(v)}<small>{pct(v)}</small></em></div>
          ))}
        </div>
      </Panel>

      <div className="st-grid2">
        <Panel title={t("mc.months")} meta={<small>{t("mc.monthsSub")}</small>}>
          <div className="mc-months num">
            {periods.map((p, i) => {
              const f = flowOf(p), now = i === periods.length - 1;
              return (
                <div className={`mc-mo${now ? " now" : ""}`} key={p.from}>
                  <div className="mc-col" aria-hidden="true">{f.base > 0 && f.parts.map(([k, v]) => v > 0 && <i key={k} style={{ flexGrow: v, background: MONEY_COLORS[k] }} />)}</div>
                  <b>{fmt.monthShort(monthOf(p))}</b>
                  <span>{p.savingRate === null ? "-" : t("mc.rate", { p: Math.round(p.savingRate * 100) })}</span>
                </div>
              );
            })}
          </div>
        </Panel>
        {(fixed.length > 0 || missing.length > 0) && (
          <Panel title={t("mc.fixedTitle", { m: money(fixedSum) })} meta={last && last.fixed > 0 && <small>{t("mc.fixedPrev", { m: money(last.fixed) })}</small>}>
            <div className="mc-rows num">
              {fixed.map((f) => {
                const d = f.prev === null ? 0 : f.amount - f.prev;
                return (
                  <div className="mc-r" key={`f-${f.key}`}>
                    <span>{f.memo || t("cat.fixed")}</span>
                    <em className={d > 0 ? "up" : d < 0 ? "down" : ""}>{d === 0 ? "" : `${d > 0 ? "+" : "−"}${money(Math.abs(d))}`}</em>
                    <b>{money(f.amount)}</b>
                  </div>
                );
              })}
              {missing.map((m) => (
                <div className="mc-r yet" key={`y-${m.key}`}><span>{m.memo}</span><em>{t("mc.notYet")}</em><b>{money(m.amount)}</b></div>
              ))}
            </div>
          </Panel>
        )}
      </div>

      <Panel title={t("mc.check")} meta={checks > 0 && <small>{checks}</small>}>
        {checks === 0 && <p className="mc-quiet">{t("mc.checkNone")}</p>}
        <div className="mc-chks">
          {recurring.map((r) => (
            <div className="mc-chk num" key={`r-${r.key}`}>
              <div className="mc-chk-t"><b>{r.memo}</b><span>{t("mc.varTag", { c: t(`cat.${categoryOf(r.category)}` as Key) })}</span></div>
              <em>{money(r.amount)}</em>
              <p>{t("mc.rec", { n: r.periods, d: r.day })}</p>
              <div className="mc-acts">
                <button type="button" className="go" onClick={() => act({ action: "fixed", ids: r.ids })}>{t("mc.toFixed")}</button>
                <button type="button" onClick={() => act({ action: "variable", key: r.key })}>{t("mc.keepVar")}</button>
              </div>
            </div>
          ))}
          {missing.map((m) => (
            <div className="mc-chk num" key={`m-${m.key}`}>
              <div className="mc-chk-t"><b>{m.memo}</b><span>{t("mc.fixed")}</span></div>
              <em>{money(m.amount)}</em>
              <p>{t("mc.miss", { d: m.day })}</p>
              <div className="mc-acts">
                <button type="button" className="go" onClick={() => logMissing(m)}>{t("mc.logIt")}</button>
                <button type="button" onClick={() => act({ action: "skip", key: m.key, period: period.from })}>{t("mc.noneThis")}</button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </section>
  );
}
