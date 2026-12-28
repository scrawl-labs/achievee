"use client";
import { IconButton, Paper } from "@achievee/ui";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { MonthData } from "@/lib/types";
import { addDays, mondayOf } from "@/lib/dates";
import { browserTz, todayStr } from "@/lib/clientTime";
import Icon from "./Icon";
import { emoLang, familyById, wordText } from "@/lib/emotions";
import { diaryText, familyAdj, groupByMain, mainFamily } from "@/lib/emotionWhy";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import SpendReview from "./SpendReview";
import GoalList from "./GoalList";
import { css, Flower, tone } from "./EmoFlower";
import { tally, type WorkoutRow } from "@/lib/workout";
import { type IntakeRow, daysMet, DEFAULT_GOALS } from "@/lib/intake";
import type { Key } from "@/lib/i18n";

type Fields = { good: string; hard: string; plan: string; note: string };
type Review = Fields & { week: string; saved?: boolean };
type DiaryRow = { date: string; mood: string | null; body?: string; emotions?: string[] };
type Money = { date: string; amount: number }[];
const EMPTY: Fields = { good: "", hard: "", plan: "", note: "" };
const MARK = "\u0001";
const monthUrl = (ym: string) => `/api/month?ym=${ym}&tz=${encodeURIComponent(browserTz())}`;
const put = (b: Review) => fetch("/api/review", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.ok, () => false);
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const sum = (rows: Money | null) => (rows ?? []).reduce((s, r) => s + r.amount, 0);
const firstLine = (r: Fields) => (r.good || r.hard || r.plan || r.note).trim().split("\n")[0];

/**
 * The weekly review: the week as feelings first (one sentence and seven flowers; a flower opens that day's diary),
 * then one question that saves itself, the week's goals, and the week's numbers as a few plain sentences.
 */
export default function WeeklyReview({ sel, setSel, onPlan }: { sel: string; setSel: (d: string) => void; onPlan?: () => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const week = mondayOf(sel), end = addDays(week, 7);
  const today = todayStr();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const yms = [...new Set([week.slice(0, 7), addDays(week, 6).slice(0, 7)])];

  // ---- the week's diary and feelings
  const d1 = useApi<DiaryRow[]>(`/api/diary?ym=${yms[0]}`).data;
  const d2 = useApi<DiaryRow[]>(yms[1] ? `/api/diary?ym=${yms[1]}` : null).data;
  const diary = useMemo(() => new Map([...(d1 ?? []), ...(d2 ?? [])].filter((r) => days.includes(r.date)).map((r) => [r.date, r])), [d1, d2, days]);
  const groups = useMemo(() => groupByMain([...diary.values()].map((r) => ({ date: r.date, ids: r.emotions ?? [] }))), [diary]);
  const felt = groups.reduce((n, g) => n + g.dates.length, 0);
  const [openDay, setOpenDay] = useState<string | null>(null);
  useEffect(() => { setOpenDay(null); }, [week]);

  // ---- the week's numbers
  const m1 = useApi<MonthData>(monthUrl(yms[0])).data;
  const m2 = useApi<MonthData>(yms[1] ? monthUrl(yms[1]) : null).data;
  const spent = useApi<Money>(`/api/expenses?from=${week}&to=${end}`).data;
  const wos = useApi<WorkoutRow[]>(`/api/workouts?from=${week}&to=${end}`).data;
  const intakeRows = useApi<IntakeRow[]>(`/api/intake?from=${week}&to=${end}`).data ?? [];
  const goals = useApi<{ intakeGoals: typeof DEFAULT_GOALS }>("/api/settings").data?.intakeGoals ?? DEFAULT_GOALS;
  const rate = useMemo(() => {
    const byDay = { ...(m1?.days ?? {}), ...(m2?.days ?? {}) };
    let done = 0, total = 0;
    for (const d of days) { const x = byDay[d]; if (x && x.total > 0) { done += x.done; total += x.total; } }
    return total ? done / total : null;
  }, [m1, m2, days]);
  const written = [...diary.values()].filter((r) => (r.body ?? "").trim() !== "" || (r.emotions?.length ?? 0) > 0).length;
  const wo = tally(wos ?? [], week, end);
  const woTime = wo.minutes >= 60 ? t("foc.dur", { h: Math.floor(wo.minutes / 60), m: wo.minutes % 60 }) : t("foc.min", { m: wo.minutes });
  const water = daysMet(intakeRows, "water", goals.water), protein = daysMet(intakeRows, "protein", goals.protein);
  const [spendOpen, setSpendOpen] = useState(false);

  // ---- the review: saves a moment after typing stops, and right away when leaving the week
  const { data, reload } = useApi<Review>(`/api/review?week=${week}`);
  const past = useApi<Review[]>("/api/review?list=1");
  const [f, setF] = useState<Fields>(EMPTY);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"saved" | "saving" | "failed">("saved");
  const shown = useRef<string | null>(null), dirty = useRef(false), edits = useRef(0);
  const pending = useRef<Review | null>(null);
  useEffect(() => {
    if (shown.current === week && dirty.current) return; // never replace what is being typed
    if (data && data.week !== week) return;
    const next = data ? { good: data.good, hard: data.hard, plan: data.plan, note: data.note } : EMPTY;
    if (shown.current !== week) setMore(!!(next.hard || next.plan || next.note));
    shown.current = week;
    setF(next); setState("saved");
  }, [data, week]);
  useEffect(() => { if (dirty.current && shown.current) pending.current = { week: shown.current, ...f }; }, [f]);
  const save = async () => {
    const at = edits.current, r = pending.current;
    if (!r) return;
    setState("saving");
    if (!(await put(r))) { setState("failed"); return; }
    if (edits.current !== at) return; // more was typed meanwhile: the next autosave sends it
    dirty.current = false; pending.current = null; setState("saved");
    void reload(); void past.reload();
  };
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    if (!dirty.current) return;
    const id = window.setTimeout(() => { void saveRef.current(); }, 800);
    return () => window.clearTimeout(id);
  }, [f]);
  useEffect(() => () => {
    const r = pending.current;
    if (!dirty.current || !r) return;
    dirty.current = false; pending.current = null;
    void put(r).then(() => past.reload());
  }, [week]); // eslint-disable-line react-hooks/exhaustive-deps -- runs when the week changes
  const set = (k: keyof Fields, v: string) => { edits.current += 1; dirty.current = true; setState("saving"); setF((x) => ({ ...x, [k]: v })); };

  /** A sentence with its values in bold: `{n}` in the translation becomes <b>n</b>. */
  const rich = (key: Key, vars: Record<string, string | number>) => {
    const parts = t(key, Object.fromEntries(Object.keys(vars).map((k) => [k, `${MARK}${k}${MARK}`]))).split(MARK);
    return <p>{parts.map((p, i) => (i % 2 ? <b key={i}>{vars[p]}</b> : <Fragment key={i}>{p}</Fragment>))}</p>;
  };

  const top = groups[0]?.family ?? null;
  const lead = (() => {
    if (!top) return <p className="emo-sub">{t("wk.leadNone")}</p>;
    const [x, y = ""] = t(felt === 1 ? "wk.leadOne" : "wk.lead", { a: MARK }).split(MARK);
    return <p className="emo-lead">{x}<em style={css(tone(top))}>{familyAdj(top, lang)}</em>{y}</p>;
  })();
  const opened = openDay ? diary.get(openDay) : undefined;
  const openedText = opened ? diaryText(opened.body ?? "") : "";
  const total = sum(spent);
  const question = (k: keyof Fields, label: string, rows: number) => (
    <label className="wk-q" key={k}><span>{label}</span>
      <Paper className="wk-paper" rows={rows} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  const others = (past.data ?? []).filter((r) => r.week !== week);

  return (
    <div className="wk">
      <div className="wk-side">
      <div className="wk-head">
        <IconButton label={t("common.prev")} icon={<Icon name="left" />} type="submit" onClick={() => setSel(addDays(sel, -7))} />
        <h2>{fmt.monthDay(week)} – {fmt.monthDay(addDays(week, 6))}</h2>
        <IconButton label={t("common.next")} icon={<Icon name="right" />} type="submit" onClick={() => setSel(addDays(sel, 7))} />
      </div>

      {lead}
      <div className="emo-strip wk-strip">
        {days.map((d) => {
          const r = diary.get(d), ids = r?.emotions ?? [], fam = ids.length ? mainFamily(ids) : null;
          const has = !!r && (ids.length > 0 || diaryText(r.body ?? "") !== "");
          const label = d === today ? t("common.today") : fmt.weekdayShort(dow(d));
          const cls = [d === today ? "today" : d > today ? "later" : "", openDay === d ? "on" : ""].filter(Boolean).join(" ") || undefined;
          return has
            ? <button key={d} type="button" className={cls} aria-expanded={openDay === d} onClick={() => setOpenDay((x) => (x === d ? null : d))}
                aria-label={`${fmt.monthDay(d)} ${fam ? familyById(fam)?.[lang] ?? "" : ""}`}><Flower fam={fam} /><small>{label}</small></button>
            : <div key={d} className={cls}><Flower fam={null} /><small>{label}</small></div>;
        })}
      </div>
      {opened && (
        <div className="wk-day">
          <span className="emo-e-d"><b>{fmt.monthDay(opened.date)} {fmt.weekdayLong(dow(opened.date))}</b>
            {(opened.emotions ?? []).map((id) => <span key={id} className="emo-tag">{wordText(id, lang)}</span>)}</span>
          {openedText ? <span className="emo-e-body">{openedText}</span> : <span className="wk-day-none">{t("wk.noDiary")}</span>}
        </div>
      )}

      </div>

      <div className="wk-main">
      <section className="wk-write">
        <label className="wk-q wk-q1"><span>{t("wk.q")}</span>
          <Paper className="wk-paper" rows={3} value={f.good} onChange={(e) => set("good", e.target.value)} />
        </label>
        <div className="wk-write-foot">
          <small className="wk-status" aria-live="polite">{state === "failed"
            ? <button type="button" onClick={() => void save()}>{t("diary.retry")}</button>
            : state === "saving" ? t("diary.saving") : data?.saved ? t("wk.saved") : ""}</small>
          <button type="button" className="wk-more" aria-expanded={more} onClick={() => setMore((x) => !x)}>{more ? t("emo.g.less") : t("wk.more")}</button>
        </div>
        {more && (
          <div className="wk-more-qs">
            {question("hard", t("wk.hard"), 3)}
            {question("plan", t("wk.plan"), 2)}
            {question("note", t("wk.note"), 2)}
          </div>
        )}
        {/* this week's review leads on to planning the next one */}
        {onPlan && week === mondayOf(today) && (
          <button type="button" className="wk-plan" onClick={onPlan}>
            <span><b>{t("plan.open")}</b><small>{t("plan.openSub")}</small></span>
            <Icon name="right" size={18} />
          </button>
        )}
      </section>

      <section className="panel wk-goals"><GoalList key={week} scope="week" periodStart={week} label={t("goal.week")} /></section>

      <section className="wk-rec">
        <h3>{t("wk.rec")}</h3>
        <div className="wk-lines">
          {rate !== null && rich("wk.r.todo", { p: `${Math.round(rate * 100)}%` })}
          {written > 0 && rich("wk.r.diary", { n: written })}
          {wo.sessions > 0 && rich("wk.r.wo", { n: wo.sessions, time: woTime })}
          {(water > 0 || protein > 0) && rich("wk.r.in", { water, protein })}
          {!spent ? null : total > 0 ? rich("wk.r.spend", { m: fmt.money(total) })
            : <p>{t("wk.spendNone")}</p>}
        </div>
        {total > 0 && <button type="button" className="wk-more" aria-expanded={spendOpen} onClick={() => setSpendOpen((x) => !x)}>{spendOpen ? t("emo.g.less") : t("wk.detail")}</button>}
        {spendOpen && <div className="wk-spend"><SpendReview week={week} /></div>}
      </section>

      {others.length > 0 && (
        <section className="wk-past">
          <h3>{t("wk.past")}</h3>
          {others.map((r) => (
            <button key={r.week} type="button" onClick={() => { setSel(r.week); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              <small>{fmt.monthDay(r.week)} – {fmt.monthDay(addDays(r.week, 6))}</small>
              <span>{firstLine(r)}</span>
            </button>
          ))}
        </section>
      )}
      </div>
    </div>
  );
}
