"use client";
import { Fragment, useId, useState } from "react";
import type { MonthData, Stats } from "@/lib/types";
import type { Key } from "@/lib/i18n";
import { addDays, dow, monthEnd } from "@/lib/dates";
import { type Growth, type Metric } from "@/lib/growth";
import { buckets, daysCounted, familyShares, heatLevel, niceScale, rateLevel, topWords, type Bucket, type Grain } from "@/lib/statsDash";
import { trendAverages, type PeriodMoney } from "@/lib/moneyTrend";
import type { WorkoutRow } from "@/lib/workout";
import { weeksBack, workoutTrend } from "@/lib/workoutTrend";
import { contexts, tallies, MIN_FAMILY_DAYS } from "@/lib/emotionContext";
import { emoLang, familyById, wordById, wordText } from "@/lib/emotions";
import type { Interval } from "@/lib/insights";
import { todayStr } from "@/lib/clientTime";
import { css, tone } from "./EmoFlower";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import { useWide } from "./useWide";
import { LetterButton } from "./LetterEntry";
import { Kpi, Panel, Skel, SkelRows, useWidth } from "./Dash";

/*
 * The stats tab as a dashboard: the month's numbers as cards, one of them over time, then panels for days,
 * weekdays, money, exercise and feelings. Every panel counts what was done, never what was missed.
 */

const MARK = "\u0001";
const SHOWN: Metric[] = ["todos", "workouts", "diary", "words", "goals", "saved"];
const OPTIONAL = new Set<Metric>(["goals", "saved"]);
const SOFAR_ORDER: Metric[] = ["todos", "diary", "workouts", "words", "goals"];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const GRAINS: Grain[] = ["day", "week", "month"];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;


/** A smooth line through the points that never overshoots them (monotone cubic). */
function smooth(P: [number, number][]) {
  const n = P.length;
  if (n < 2) return n ? `M${P[0][0]},${P[0][1]}` : "";
  const dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = (P[i + 1][1] - P[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${P[0][0]},${P[0][1]}`;
  for (let i = 0; i < n - 1; i++) { const s = dx[i] / 3; d += ` C${P[i][0] + s},${P[i][1] + t[i] * s} ${P[i + 1][0] - s},${P[i + 1][1] - t[i + 1] * s} ${P[i + 1][0]},${P[i + 1][1]}`; }
  return d;
}

export default function StatsView({ stats, month, sel, startDay, goal }: { stats: Stats | null; month: MonthData | null; sel: string; startDay: number; goal: number }) {
  const { t, fmt } = useI18n();
  const ym = sel.slice(0, 7);
  const g = useApi<Growth>(`/api/growth?ym=${ym}`).data;
  // money is counted by pay period, the same as the money tab (and the money panel below), not by calendar month:
  // with pay on the 25th, the month's saving lands on the 25th of the month before
  const payApi = useApi<{ periods: PeriodMoney[] }>(`/api/trends/money?anchor=${sel}&startDay=${startDay}&n=6`), pay = payApi.data?.periods;
  const [metric, setMetric] = useState<Metric>("todos");
  // a phone fits a month of days only as a zigzag, so it starts on weeks; a picked grain stays
  const wide = useWide(861);
  const [picked, setGrain] = useState<Grain | null>(null);
  const grain: Grain = picked ?? (wide ? "day" : "week");
  if (!stats || !month || !g || g.ym !== ym || (!pay && !payApi.error)) return (
    // the page's shape in grey while the numbers come in, not an empty screen
    <section className="st st-loading" aria-busy="true">
      <div className="st-sech"><Skel w={180} h={22} /></div>
      <p className="st-lead"><Skel w="46%" h={14} /></p>
      <div className="st-kpis n4">{[0, 1, 2, 3].map((i) => <Kpi key={i} label={<Skel w={48} h={10} />} value="" loading />)}</div>
      <section className="st-panel"><header className="st-ph"><Skel w={120} h={14} /></header><SkelRows n={4} /></section>
    </section>
  );

  const today = todayStr();
  const last = ym === today.slice(0, 7) ? today : ym < today.slice(0, 7) ? monthEnd(`${ym}-01`) : `${ym}-01`;
  const cur = { ...g.months[g.months.length - 1] }, prev = g.months[g.months.length - 2] && { ...g.months[g.months.length - 2] };
  if (pay?.length) { cur.saved = pay[pay.length - 1].saved; if (prev) prev.saved = pay[pay.length - 2]?.saved ?? 0; }
  const empty = SHOWN.every((m) => g.total[m] === 0);
  const tiles = SHOWN.filter((m) => !OPTIONAL.has(m) || g.total[m] > 0);
  const shown = tiles.includes(metric) ? metric : "todos";
  const hours = (min: number) => (min >= 60 ? t("foc.dur", { h: Math.floor(min / 60), m: min % 60 }) : t("foc.min", { m: min }));
  const unit = (m: Metric) => (m === "workouts" ? "gr.u.times" : m === "diary" ? "gr.u.days" : "gr.u.n") as Key;
  const value = (m: Metric, n: number) => (m === "saved" ? fmt.money(n) : t(unit(m), { n }));
  // the number big and its unit small: "40" + "개"
  const big = (m: Metric, n: number) => {
    if (m === "saved") return <>{fmt.money(n)}</>;
    const [a, b] = t(unit(m), { n: MARK }).split(MARK);
    return <>{a}{n.toLocaleString()}<span>{b}</span></>;
  };

  let headline: string;
  if (empty) headline = t("gr.empty");
  else if (g.grew.length) headline = t(`gr.up.${g.grew[0].metric}` as Key, { n: g.grew[0].diff, m: fmt.money(g.grew[0].diff) });
  else { const m = SOFAR_ORDER.find((k) => g.total[k] > 0) ?? "todos"; headline = t(`gr.sofar.${m}` as Key, { n: g.total[m] }); }
  const miles = g.milestones.filter((x) => x.metric !== "saved").map((x) => t(`st.mile.${x.metric}` as Key, { n: x.at }));
  const days = g.since ? daysBetween(g.since, last < today ? last : today) + 1 : 0;

  return (
    <section className="st" aria-label={t("st.glance", { m: fmt.month(ym) })}>
      <div className="st-sech">
        <h2>{t("st.glance", { m: fmt.month(ym) })}</h2>
        {!empty ? <LetterButton ym={ym} /> : <small>{t("st.vsPrev")}</small>}
      </div>
      <p className="st-lead">{headline}{miles.length > 0 && " " + miles.join(" ")}</p>

      <div className={`st-kpis num n${tiles.length}`}>
        {tiles.map((m) => (
          <div className="st-kpi static" key={m}>
            <small>{t(`gr.m.${m}` as Key)}</small>
            <b className="st-v">{big(m, cur[m])}</b>
            <span className="st-d">
              {m === "words" ? t("gr.total", { v: value(m, g.total[m]) })
                : m === "workouts" && cur.minutes > 0 ? `${hours(cur.minutes)}, ${t("st.prev", { v: value(m, prev?.[m] ?? 0) })}`
                : t("st.prev", { v: value(m, prev?.[m] ?? 0) })}
            </span>
          </div>
        ))}
      </div>

      <Trend g={g} metric={shown} metrics={tiles} setMetric={setMetric} grain={grain} setGrain={setGrain} ym={ym} last={last} stats={stats} value={value} />

      <div className="st-grid2">
        <Heat month={month} ym={ym} today={today} />
        <Weekdays stats={stats} />
      </div>
      <Money anchor={sel} startDay={startDay} />
      <div className="st-grid2">
        <Workouts sel={sel} goal={goal} hours={hours} />
        <Feelings ym={ym} />
      </div>
      <div className="st-grid2">
        <Words ym={ym} />
        <Together />
      </div>
      <Body />
      {g.since && <p className="st-since">{t("gr.since", { d: fmt.date(g.since), n: days })}</p>}
    </section>
  );
}

/** The chosen number over time: each day of the month, the last eight weeks, or six months. */
function Trend({ g, metric, metrics, setMetric, grain, setGrain, ym, last, stats, value }: {
  g: Growth; metric: Metric; metrics: Metric[]; setMetric: (m: Metric) => void; grain: Grain; setGrain: (g: Grain) => void; ym: string; last: string; stats: Stats;
  value: (m: Metric, n: number) => string;
}) {
  const { t, fmt, locale } = useI18n();
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const pts: Bucket[] = buckets(g.daily, g.months, metric, grain, ym, last, g.since);
  const money = metric === "saved";
  // last month's daily average, as a dashed line on the daily chart
  const prev = g.months[g.months.length - 2];
  // counted from the first record, so days before the user started do not pull the average down
  const prevDays = prev ? daysCounted(prev.ym, daysBetween(`${prev.ym}-01`, monthEnd(`${prev.ym}-01`)) + 1, g.since) : 0;
  const avgLine = grain === "day" && prev && prev[metric] > 0 && prevDays > 0 ? prev[metric] / prevDays : null;
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const max = Math.max(...pts.map((p) => p.value), avgLine ?? 0);
  const { top, step } = niceScale(max, 4, !money);
  const H = 240, L = money ? 52 : 34, R = avgLine !== null ? 70 : 16, T = 12, B = 26;
  const n = pts.length;
  const x = (i: number) => L + (Math.max(W, 200) - L - R) * (n === 1 ? 0.5 : i / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const P = pts.map((p, i) => [x(i), y(p.value)] as [number, number]);
  const line = smooth(P);
  const fit = Math.max(2, Math.floor((Math.max(W, 200) - L - R) / 52)); // date labels that fit side by side
  const every = Math.max(1, Math.ceil((n - 1) / (fit - 1)));
  const label = (k: string) => (grain === "month" ? fmt.monthShort(k) : md(k));
  const title = (k: string) => (grain === "month" ? fmt.monthYear(k) : grain === "week" ? t("st.weekOf", { d: fmt.monthDay(k) }) : fmt.full(k));
  const show = (v: number) => (money ? fmt.money(Math.round(v)) : (Math.round(v * 10) / 10).toLocaleString(locale));
  const nice = (v: number) => (money ? compact.format(v) : String(Math.round(v * 100) / 100));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const sum = pts.reduce((s, p) => s + p.value, 0);
  const best = pts.reduce((b, p, i) => (p.value > pts[b].value ? i : b), 0);
  const allZero = sum === 0;
  const h = hover ?? null;

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left;
    let k = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(k) - px)) k = i;
    setHover(k);
  };

  return (
    <Panel
      className="st-trend"
      title={(
        <span className="st-pick">
          <select value={metric} onChange={(e) => { setMetric(e.target.value as Metric); setHover(null); }} aria-label={t("st.pick")}>
            {metrics.map((m) => <option key={m} value={m}>{t("st.trend", { x: t(`gr.m.${m}` as Key) })}</option>)}
          </select>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      )}
      meta={(
        <div className="st-seg" role="radiogroup" aria-label={t("st.trend", { x: t(`gr.m.${metric}` as Key) })}>
          {GRAINS.map((k) => <button type="button" role="radio" aria-checked={grain === k} className={grain === k ? "on" : ""} key={k} onClick={() => { setGrain(k); setHover(null); }}>{t(`st.g.${k}` as Key)}</button>)}
        </div>
      )}
      foot={[
        [t(`st.avg.${grain}` as Key), money ? show(n ? sum / n : 0) : value(metric, Math.round((n ? sum / n : 0) * 10) / 10)],
        [t(`st.best.${grain}` as Key), allZero ? "-" : `${grain === "month" ? fmt.month(pts[best].key) : grain === "week" ? t("st.weekOf", { d: fmt.monthDay(pts[best].key) }) : fmt.monthDay(pts[best].key)}, ${value(metric, pts[best].value)}`],
        metric === "todos" ? [t("st.rate"), `${Math.round(stats.rate * 100)}%`] : [t("st.sofar"), value(metric, g.total[metric])],
      ]}
    >
      <div className="st-chart" ref={ref}>
        {W > 0 && (
          <svg width={W} height={H} onPointerMove={move} onPointerLeave={() => setHover(null)} role="img" aria-label={pts.map((p) => `${label(p.key)} ${show(p.value)}`).join(", ")}>
            <defs>
              <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="st-grad0" /><stop offset="1" className="st-grad1" /></linearGradient>
            </defs>
            {ticks.map((v) => <g key={v}><line className="st-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{nice(v)}</text></g>)}
            {n > 1 && <path d={`${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${gid})`} />}
            {avgLine !== null && (
              <g className="st-avg">
                <line x1={L} x2={W - R} y1={y(avgLine)} y2={y(avgLine)} />
                <text x={W - R + 10} y={y(avgLine) - 3}>{t("st.prevAvg")}</text>
                <text x={W - R + 10} y={y(avgLine) + 11}>{t("st.prevAvg2", { v: money ? compact.format(avgLine) : (Math.round(avgLine * 10) / 10).toString() })}</text>
              </g>
            )}
            <path className="st-line" d={n > 1 ? line : ""} />
            {n === 1 && <circle className="st-dot" cx={P[0][0]} cy={P[0][1]} r={4.5} />}
            {pts.map((p, i) => ((i % every === 0 && (n - 1 - i >= every * 0.7 || n === 1)) || i === n - 1) && (
              <text key={p.key} x={x(i)} y={H - 6} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"}>{label(p.key)}</text>
            ))}
            {h !== null && <><line className="st-cross" x1={x(h)} x2={x(h)} y1={y(pts[h].value)} y2={y(0)} /><circle className="st-dot" cx={x(h)} cy={y(pts[h].value)} r={5} /></>}
          </svg>
        )}
        {allZero && <p className="st-chart-empty">{t("st.chartEmpty")}</p>}
        {h !== null && (
          <div className="st-tip" style={{ left: Math.min(x(h) + 12, W - 170), top: Math.max(0, y(pts[h].value) - 44) }}>
            <small>{title(pts[h].key)}</small>
            <span><i />{t(`gr.m.${metric}` as Key)} <b>{value(metric, pts[h].value)}</b></span>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The month as a calendar, each day shaded by the share of its to-dos done. */
function Heat({ month, ym, today }: { month: MonthData; ym: string; today: string }) {
  const { t, fmt } = useI18n();
  const first = `${ym}-01`, end = monthEnd(first);
  const lead = (dow(first) + 6) % 7;
  const dates: string[] = [];
  for (let d = first; d <= end; d = addDays(d, 1)) dates.push(d);
  return (
    <Panel title={t("st.days")} meta={<small>{t("st.daysSub")}</small>}>
      <div className="st-cal num">
        {MON_FIRST.map((d) => <span className="wd" key={d}>{fmt.weekdayShort(d)}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {dates.map((d) => {
          const day = month.days[d], fut = d > today;
          const lv = fut ? -1 : heatLevel(day?.done ?? 0, day?.total ?? 0);
          return <span key={d} className={`c l${lv}${d === today ? " today" : ""}${fut ? " fut" : ""}`} title={day && day.total ? `${fmt.monthDay(d)}  ${day.done}/${day.total}` : fmt.monthDay(d)}>{Number(d.slice(8))}</span>;
        })}
      </div>
      <div className="st-legend" aria-hidden="true"><span>{t("st.less")}</span>{[0, 1, 2, 3, 4].map((l) => <i key={l} className={`l${l}`} />)}<span>{t("st.more")}</span></div>
    </Panel>
  );
}

/** Each weekday's share of to-dos done this month, as tiles shaded by it, with the average. */
function Weekdays({ stats }: { stats: Stats }) {
  const { t, fmt } = useI18n();
  const any = stats.taskTotal > 0;
  const best = stats.byWeekday.reduce((b, w, i) => (w.rate > stats.byWeekday[b].rate ? i : b), 0);
  return (
    <Panel title={t("st.wd")} meta={<small>{t("st.wdSub")}</small>}>
      <div className="st-wd num">
        {stats.byWeekday.map((w, i) => {
          const lv = any ? rateLevel(w.rate) : 0;
          return <div key={i} className={`wt l${lv}`}><span>{fmt.weekdayLong(MON_FIRST[i])}</span><b>{Math.round(w.rate * 100)}<small>%</small></b></div>;
        })}
        <div className="wt avg"><span>{t("st.avg")}</span><b>{Math.round(stats.rate * 100)}<small>%</small></b></div>
      </div>
      {any && <p className="st-note">{t("st.wdBest", { d: fmt.weekdayLong(MON_FIRST[best]) })}</p>}
    </Panel>
  );
}

const MONEY_PARTS = [["fixed", "var(--c6)", "mc.fixed"], ["need", "var(--c3)", "mc.need"], ["waste", "var(--c1)", "mc.waste"], ["saved", "var(--c5)", "mc.saved"]] as const;

/** Six pay periods: fixed, needed, unneeded and saved stacked, income as a line across, and the saving rate on top. */
function Money({ anchor, startDay }: { anchor: string; startDay: number }) {
  const { t, fmt, locale } = useI18n();
  const [ref, W] = useWidth();
  const periods = useApi<{ periods: PeriodMoney[] }>(`/api/trends/money?anchor=${anchor}&startDay=${startDay}&n=6`).data?.periods;
  if (!periods || periods.every((p) => p.income + p.fixed + p.variable + p.saved === 0)) return null;
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const parts = (p: PeriodMoney) => [p.fixed, Math.max(0, p.variable - p.waste), p.waste, p.saved];
  const { top, step } = niceScale(Math.max(...periods.map((p) => Math.max(p.income, parts(p).reduce((a, b) => a + b, 0)))), 4, false);
  const H = 260, L = 52, R = 10, T = 26, B = 26, w = Math.max(W, 300);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const cw = (w - L - R) / periods.length, bw = Math.min(64, cw * 0.5);
  const month = (p: PeriodMoney) => fmt.monthShort(addDays(p.to, -1).slice(0, 7));
  const avg = trendAverages(periods);
  const withSpend = periods.filter((p) => p.variable > 0);
  const firstW = withSpend[0], lastW = withSpend[withSpend.length - 1];
  const wasteDiff = firstW && lastW && firstW !== lastW ? lastW.waste - firstW.waste : null;
  const fixedOnes = periods.filter((p) => p.fixed > 0);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return (
    <Panel
      className="st-money"
      title={t("st.money")}
      meta={<div className="st-mleg">{MONEY_PARTS.map(([k, c, key]) => <span key={k}><i style={{ background: c }} />{t(key)}</span>)}<span><i className="inc" />{t("st.income")}</span></div>}
      foot={[
        [t("st.avgRate"), avg.savingRate === null ? "-" : `${Math.round(avg.savingRate * 100)}%`],
        [t("st.wasteSince", { n: withSpend.length - 1 }), wasteDiff === null ? "-" : wasteDiff < 0 ? t("st.down", { m: fmt.money(-wasteDiff) }) : wasteDiff > 0 ? t("st.up", { m: fmt.money(wasteDiff) }) : t("st.same")],
        [t("st.fixedAvg"), fixedOnes.length ? fmt.money(Math.round(fixedOnes.reduce((s, p) => s + p.fixed, 0) / fixedOnes.length)) : "-"],
      ]}
    >
      <div className="st-chart" ref={ref}>
        {W > 0 && (
          <svg width={w} height={H} role="img" aria-label={t("st.money")}>
            {ticks.map((v) => <g key={v}><line className="st-grid" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v ? compact.format(v) : 0}</text></g>)}
            {periods.map((p, i) => {
              const cx = L + cw * i + cw / 2, now = i === periods.length - 1;
              let acc = 0;
              const top2 = Math.min(y(p.income), y(parts(p).reduce((a, b) => a + b, 0)));
              return (
                <g key={p.from} className={now ? "now" : ""}>
                  <title>{`${p.from} – ${addDays(p.to, -1)}\n${t("st.income")} ${fmt.money(p.income)}\n${MONEY_PARTS.map(([, , key], k) => `${t(key)} ${fmt.money(parts(p)[k])}`).join("\n")}`}</title>
                  {parts(p).map((v, k) => {
                    const y0 = y(acc), y1 = y(acc + v); acc += v;
                    return v > 0 ? <rect key={k} x={cx - bw / 2} y={y1 + 1} width={bw} height={Math.max(0, y0 - y1 - 2)} rx={3} fill={MONEY_PARTS[k][1]} opacity={now ? 1 : 0.8} /> : null;
                  })}
                  {p.income > 0 && <line className="st-inc" x1={cx - bw / 2 - 8} x2={cx + bw / 2 + 8} y1={y(p.income)} y2={y(p.income)} />}
                  {p.savingRate !== null && <text className={now ? "on" : ""} x={cx} y={top2 - 8} textAnchor="middle">{cw < 76 ? `${Math.round(p.savingRate * 100)}%` : t("st.saveRate", { p: Math.round(p.savingRate * 100) })}</text>}
                  <text className={now ? "on" : ""} x={cx} y={H - 6} textAnchor="middle">{month(p)}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </Panel>
  );
}

/** Sessions in each of the last eight weeks against the weekly goal. */
function Workouts({ sel, goal, hours }: { sel: string; goal: number; hours: (m: number) => string }) {
  const { t } = useI18n();
  const [ref, W] = useWidth();
  const first = weeksBack(sel, 8)[0];
  const { data } = useApi<WorkoutRow[]>(`/api/workouts?from=${first}&to=${addDays(first, 56)}`);
  if (!data) return null;
  const tr = workoutTrend(data, sel, 8, goal);
  if (tr.weeks.every((w) => w.sessions === 0)) return null;
  const { top } = niceScale(Math.max(tr.max, goal) + 1, 4);
  const H = 190, L = 24, R = 8, T = 12, B = 24, w = Math.max(W, 260);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const cw = (w - L - R) / tr.weeks.length, bw = Math.min(28, cw * 0.55);
  return (
    <Panel title={t("wt.title")} meta={<small>{t("st.goalLine", { n: goal })}</small>}>
      <div className="st-ws num">
        <div><small>{t("wt.met")}</small><b>{t("wt.metOf", { a: tr.metWeeks, b: tr.weeks.length })}</b></div>
        <div><small>{t("wt.avgWeek")}</small><b>{t("wo.times", { n: tr.avgSessions.toFixed(1) })}</b></div>
        <div><small>{t("wt.avgSession")}</small><b>{hours(tr.avgMinutes)}</b></div>
        {tr.topKind && <div><small>{t("wt.top")}</small><b>{t(`wo.k.${tr.topKind}` as Key)}</b></div>}
      </div>
      <div className="st-chart" ref={ref}>
        {W > 0 && (
          <svg width={w} height={H} role="img" aria-label={tr.weeks.map((x) => `${md(x.week)} ${x.sessions}`).join(", ")}>
            {Array.from({ length: top + 1 }, (_, v) => v).filter((v) => top <= 6 || v % 2 === 0).map((v) => <g key={v}><line className="st-grid" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
            {tr.weeks.map((x, i) => {
              const cx = L + cw * i + cw / 2;
              return (
                <g key={x.week}>
                  <title>{`${md(x.week)}–${md(addDays(x.week, 6))}  ${t("wo.times", { n: x.sessions })}, ${hours(x.minutes)}`}</title>
                  {x.sessions > 0 && <rect className={x.met ? "st-bar met" : "st-bar"} x={cx - bw / 2} y={y(x.sessions)} width={bw} height={y(0) - y(x.sessions)} rx={4} />}
                  <text x={cx} y={H - 6} textAnchor="middle">{md(x.week)}</text>
                </g>
              );
            })}
            {goal > 0 && <line className="st-goal" x1={L} x2={w - R} y1={y(goal)} y2={y(goal)} />}
          </svg>
        )}
      </div>
    </Panel>
  );
}

type EmoDay = { date: string; mood: string | null; ids: string[] };

/** The month's feelings by family: a ring and the counts. */
function Feelings({ ym }: { ym: string }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const { data } = useApi<EmoDay[]>("/api/emotions?days=1");
  if (!data) return null;
  const f = familyShares(data, ym);
  const name = (id: string) => familyById(id)?.[lang] ?? id;
  const items = [...f.families.map((x) => ({ key: x.id, label: name(x.id), n: x.n, color: tone(x.id) })), ...(f.other ? [{ key: "other", label: t("st.others"), n: f.other, color: "var(--fg-3)" }] : [])];
  const r = 70, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <Panel title={t("st.feel", { m: fmt.month(ym) })} meta={f.days > 0 && <small>{t("st.feelSub", { n: f.days })}</small>}>
      {f.picks === 0 ? <p className="st-none">{t("st.feelNone")}</p> : (
        <div className="st-donut num">
          <svg width={180} height={180} viewBox="0 0 180 180" role="img" aria-label={items.map((x) => `${x.label} ${x.n}`).join(", ")}>
            <circle cx={90} cy={90} r={r} className="st-ring" />
            {items.map((x) => {
              const len = (C * x.n) / f.picks, gap = items.length > 1 ? 3 : 0;
              const el = <circle key={x.key} cx={90} cy={90} r={r} fill="none" stroke={x.color} strokeWidth={24} strokeDasharray={`${Math.max(0, len - gap)} ${C - len + gap}`} strokeDashoffset={-off} transform="rotate(-90 90 90)" />;
              off += len;
              return el;
            })}
            <text x={90} y={84} textAnchor="middle" className="st-dn-k">{t("st.most")}</text>
            <text x={90} y={106} textAnchor="middle" className="st-dn-v">{items[0].label}</text>
          </svg>
          <div className="st-dl">
            {items.map((x) => <div key={x.key}><i style={{ background: x.color }} /><span>{x.label}</span><b>{t("st.times", { n: x.n })}</b><em>{Math.round((x.n / f.picks) * 100)}%</em></div>)}
          </div>
        </div>
      )}
    </Panel>
  );
}

/** The month's ten most picked words, bigger for more picks, in their feeling's colour. */
function Words({ ym }: { ym: string }) {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const { data } = useApi<EmoDay[]>("/api/emotions?days=1");
  if (!data) return null;
  const top = topWords(data, ym, 10);
  if (top.length === 0) return null;
  const max = top[0].n, min = top[top.length - 1].n;
  // the most picked in the middle, the rest alternating out to the sides
  const placed: typeof top = [];
  top.forEach((w, i) => (i % 2 ? placed.push(w) : placed.unshift(w)));
  return (
    <Panel title={t("st.words")} meta={<small>{t("st.top", { n: top.length })}</small>}>
      <div className="st-cloud">
        {placed.map((w) => {
          const k = max === min ? 1 : (w.n - min) / (max - min);
          return <span key={w.id} className="st-word" title={`${w.n}`} style={{ fontSize: Math.round(15 + k * 15), ...css(tone(wordById(w.id)?.family)) }}>{wordText(w.id, lang)}</span>;
        })}
      </div>
    </Panel>
  );
}

type Ctx = { exercise: string[]; unneeded: string[]; from: string };

/** Which feelings came with exercise or unneeded spending: two bars each, with it and without. */
function Together() {
  const { t, locale } = useI18n();
  const lang = emoLang(locale);
  const { data } = useApi<EmoDay[]>("/api/emotions?days=1");
  const { data: ctx } = useApi<Ctx>(`/api/stats/emotion-context?today=${todayStr()}`);
  if (!data || !ctx || data.length === 0) return null;
  const days = data.filter((d) => d.date >= ctx.from);
  const name = (id: string) => familyById(id)?.[lang] ?? "";
  const rows = [
    ...contexts(days, new Set(ctx.exercise)).map((c) => ({ ...c, key: "st.ctxEx" as const })),
    ...contexts(days, new Set(ctx.unneeded)).map((c) => ({ ...c, key: "st.ctxWs" as const })),
  ];
  const counts = rows.length ? [] : tallies(days, { exercise: new Set(ctx.exercise), unneeded: new Set(ctx.unneeded) });
  const pct = (x: number) => Math.round(x * 100);
  return (
    <Panel title={t("emo.cTitle")}>
      {rows.length > 0 ? (
        <div className="st-ins num">
          {rows.map((c) => (
            <div className="st-in" key={c.key + c.family} style={css(tone(c.family))}>
              <p>{t(c.key, { f: name(c.family) })}</p>
              <div className="r"><span>{t("st.withIt")}</span><div className="bar"><i style={{ width: `${pct(c.withRate)}%` }} /></div><em>{pct(c.withRate)}%</em></div>
              <div className="r o"><span>{t("st.otherDays")}</span><div className="bar"><i style={{ width: `${pct(c.otherRate)}%` }} /></div><em>{pct(c.otherRate)}%</em></div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {counts.length > 0 && <ul className="st-tally">{counts.map((c) => <li key={c.family}>{t("emo.cTally", { f: name(c.family), n: c.days, a: c.exercise, b: c.unneeded })}</li>)}</ul>}
          <p className="st-note">{t("emo.cNeed", { n: MIN_FAMILY_DAYS })}</p>
        </>
      )}
      <p className="st-note">{t("emo.cNote")}</p>
    </Panel>
  );
}

/** Body fat between readings next to exercise per week, when there are readings. */
function Body() {
  const { t, fmt } = useI18n();
  const { data } = useApi<{ body: Interval[] }>(`/api/stats/insights?today=${todayStr()}`);
  if (!data || data.body.length === 0) return null;
  return (
    <Panel className="st-body" title={t("bw.title")}>
      <div className="bw-rows">
        {data.body.map((i) => (
          <Fragment key={i.to}>
            <div className="bw-row">
              <span>{fmt.monthDay(i.from)} → {fmt.monthDay(i.to)}</span>
              <b className={i.fatChange < 0 ? "down" : i.fatChange > 0 ? "up" : ""}>{t("bw.fat", { d: `${i.fatChange > 0 ? "+" : i.fatChange < 0 ? "−" : ""}${(Math.abs(i.fatChange) / 10).toFixed(1)}` })}</b>
              <em>{t("bw.perWeek", { n: i.perWeek.toFixed(1) })}</em>
            </div>
          </Fragment>
        ))}
      </div>
      <p className="st-note">{t("bw.note")}</p>
    </Panel>
  );
}
