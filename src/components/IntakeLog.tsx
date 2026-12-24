"use client";
import { Button, Field, IconButton, Select } from "@achievee/ui";
import { useState } from "react";
import { INTAKE_KINDS, type IntakeKind, type IntakeRow, dayTotal, daysMet, liters } from "@/lib/intake";
import type { Key } from "@/lib/i18n";
import { addDays, dow as dowOf, mondayOf } from "@/lib/dates";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import Icon from "./Icon";
import { Kpi, Panel } from "./Dash";

const send = (method: string, body: unknown) =>
  fetch("/api/intake", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const QUICK: Record<IntakeKind, number[]> = { water: [250, 500], protein: [10, 20, 30] };
const GOALS: Record<IntakeKind, number[]> = {
  water: [1000, 1500, 2000, 2500, 3000, 3500, 4000],
  protein: [40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200],
};
const fmtAmount = (k: IntakeKind, n: number) => (k === "water" ? liters(n) : `${n}g`);

/** Today's water and protein: quick-add buttons toward a goal. Items are fixed (water, protein); the goals are the user's own. */
export default function IntakeLog({ sel, goals, onGoal }: { sel: string; goals: Record<IntakeKind, number>; onGoal: (k: IntakeKind, v: number) => void }) {
  const { t, fmt } = useI18n();
  const week = mondayOf(sel);
  const { data, reload } = useApi<IntakeRow[]>(`/api/intake?from=${week}&to=${addDays(week, 7)}`);
  const rows = data ?? [];
  const [custom, setCustom] = useState<Record<IntakeKind, string>>({ water: "", protein: "" });
  const [editing, setEditing] = useState<IntakeKind | null>(null);
  const [exact, setExact] = useState("");

  const add = async (k: IntakeKind, delta: number) => { await send("POST", { date: sel, kind: k, delta }); reload(); };
  const addCustom = async (e: React.FormEvent, k: IntakeKind) => {
    e.preventDefault();
    const n = Number(custom[k].replace(/[^\d]/g, ""));
    if (!n) return;
    await add(k, n);
    setCustom({ ...custom, [k]: "" });
  };
  const saveExact = async (e: React.FormEvent, k: IntakeKind) => {
    e.preventDefault();
    const n = Number(exact.replace(/[^\d]/g, ""));
    await send("PUT", { date: sel, kind: k, amount: k === "water" ? n : n });
    setEditing(null); reload();
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const unit = (k: IntakeKind) => (k === "water" ? "ml" : "g");
  const sofar = days.filter((d) => d <= sel); // the week up to the chosen day

  return (
    <>
      <div className="st-kpis num n4">
        {/* today's amounts are in the panels below, so the row looks at the week: the daily average so far, and the days the goal was met */}
        {INTAKE_KINDS.map((k) => {
          const avg = Math.round(sofar.reduce((s, d) => s + dayTotal(rows, d, k), 0) / sofar.length / (k === "water" ? 10 : 1)) * (k === "water" ? 10 : 1);
          return <Kpi key={k} label={t("hl.avgWeek", { k: t(`in.${k}` as Key) })} value={<>{fmtAmount(k, avg)}<span>/ {fmtAmount(k, goals[k])}</span></>} sub={t("hl.avgDays", { n: sofar.length })} />;
        })}
        {INTAKE_KINDS.map((k) => (
          <Kpi key={`w-${k}`} label={t("hl.metWeek", { k: t(`in.${k}` as Key) })} value={<>{daysMet(rows, k, goals[k])}<span>/ 7</span></>} />
        ))}
      </div>

      <div className="st-grid2 intake">
        {INTAKE_KINDS.map((k) => {
          const total = dayTotal(rows, sel, k), goal = goals[k];
          const options = GOALS[k].includes(goal) ? GOALS[k] : [...GOALS[k], goal].sort((a, b) => a - b);
          return (
            <Panel key={k} title={t(`in.${k}` as Key)} meta={
              <Select className="hl-sel" value={goal} onChange={(e) => onGoal(k, Number(e.target.value))} aria-label={`${t(`in.${k}` as Key)} ${t("in.goal")}`}>
                {options.map((n) => <option key={n} value={n}>{t("in.goal")} {fmtAmount(k, n)}</option>)}
              </Select>
            }>
              <div className="intake-card">
                {editing === k ? (
                  <form className="intake-exact" onSubmit={(e) => saveExact(e, k)}>
                    <Field inputMode="numeric" value={exact} onChange={(e) => setExact(e.target.value)} autoFocus aria-label={t(`in.${k}` as Key)} />
                    <span className="muted">{unit(k)}</span>
                    <Button variant="primary" type="submit">{t("common.save")}</Button>
                    <Button type="button" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
                  </form>
                ) : (
                  <div className="row between">
                    <div className="intake-val num"><strong>{fmtAmount(k, total)}</strong><span> / {fmtAmount(k, goal)}</span><small className={total >= goal ? "met" : ""}>{total >= goal ? t("hl.full") : t("hl.left", { v: fmtAmount(k, goal - total) })}</small></div>
                    <IconButton label={t("common.edit")} icon={<Icon name="edit" size={16} />} type="button" onClick={() => { setEditing(k); setExact(String(total)); }} />
                  </div>
                )}
                <div className="intake-bar" role="progressbar" aria-valuenow={total} aria-valuemax={goal}><i className={total >= goal ? "met" : ""} style={{ width: `${Math.min(100, (total / goal) * 100)}%` }} /></div>
                <div className="intake-quick">
                  {QUICK[k].map((n) => <Button type="button" key={n} onClick={() => add(k, n)}>+{n}{unit(k)}</Button>)}
                </div>
                <form className="intake-custom" onSubmit={(e) => addCustom(e, k)}>
                  <Field inputMode="numeric" placeholder={`${t("in.custom")} (${unit(k)})`} value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} aria-label={t("in.custom")} />
                  <Button type="submit" disabled={!custom[k].trim()}>{t("common.add")}</Button>
                </form>
                <div className="hl-days num" role="img" aria-label={days.map((d) => `${fmt.weekdayShort(dowOf(d))} ${fmtAmount(k, dayTotal(rows, d, k))}`).join(", ")}>
                  {days.map((d) => {
                    const v = dayTotal(rows, d, k);
                    return (
                      <div key={d} className={`${d === sel ? "sel" : ""}${d > sel ? " fut" : ""}`}>
                        <i><s className={v >= goal ? "met" : ""} style={{ height: `${Math.min(100, (v / goal) * 100)}%` }} /></i>
                        <span>{fmt.weekdayShort(dowOf(d))}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </>
  );
}
