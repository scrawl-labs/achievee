"use client";
import type { MonthData, Stats } from "@/lib/types";
import { todayStr } from "@/lib/clientTime";
import Blob, { Confetti } from "./Blob";
import { levelOf as level } from "@/lib/level";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import WorkList from "./WorkList";
import GoalList from "./GoalList";
import TodoList from "./TodoList";
import { periodStartOf } from "@/lib/goalsUi";
import { addDays } from "@/lib/dates";
import { browserTz } from "@/lib/clientTime";
import type { WorkItem } from "@/lib/integrations/types";
import { emoLang, wordText } from "@/lib/emotions";
import { addMonths } from "@/lib/dates";
import type { WorkoutRow } from "@/lib/workout";
import { type IntakeRow, dayTotal, liters } from "@/lib/intake";
import type { Key } from "@/lib/i18n";
import Upcoming from "./Upcoming";
import type { GMode } from "./ScheduleView";

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

type Props = {
  ym: string; month: MonthData | null; stats: Stats | null; sel: string; setSel: (d: string) => void; onDiary: () => void;
  onSchedule: (date: string, mode: GMode, kind?: "appointment") => void; // opens the Schedule tab on that day
  onOpen: (tab: "workout" | "expense") => void;     // a summary tile opens its tab
};

export default function CalendarView({ ym, month, stats, sel, setSel, onDiary, onSchedule, onOpen }: Props) {
  const { t, fmt, locale } = useI18n();
  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayStr();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const data = month?.ym === ym ? month : null;
  const day = data?.days[sel];

  const diary = useApi<{ date: string; body: string; emotions?: string[] }[]>(`/api/diary?ym=${ym}`).data ?? [];
  const spent = useApi<{ date: string; amount: number }[]>(`/api/expenses?ym=${ym}`).data ?? [];
  const work = useApi<{ items: WorkItem[]; errors: string[]; connected: string[] }>(`/api/work?from=${sel}&to=${addDays(sel, 1)}&tz=${encodeURIComponent(browserTz())}`).data;
  const wos = useApi<WorkoutRow[]>(`/api/workouts?from=${ym}-01&to=${addMonths(`${ym}-01`, 1)}`).data ?? [];
  const dayWos = wos.filter((w) => w.date === sel);
  const intakes = useApi<IntakeRow[]>(`/api/intake?from=${sel}&to=${addDays(sel, 1)}`).data ?? [];
  const dayWater = dayTotal(intakes, sel, "water"), dayProtein = dayTotal(intakes, sel, "protein");
  const entry = diary.find((d) => d.date === sel);
  const note = entry?.body;
  const emotions = entry?.emotions ?? [];
  const diaryDays = new Set(diary.map((d) => d.date));
  const woMin = dayWos.reduce((a, w) => a + w.minutes, 0);
  const daySpent = spent.filter((s) => s.date === sel).reduce((a, s) => a + s.amount, 0);

  const isToday = sel === today;
  const kv = (label: string, value: string | null, open: () => void) => (
    <button type="button" className="kv" onClick={open}><span>{label}</span>{value ? <b>{value}</b> : <em>{t("home.log")}</em>}</button>
  );
  return (
    <div className="home">
      <section className="hm-cal" aria-label={fmt.monthYear(ym)}>
        {/* the month's numbers in one quiet line, not a row of cards */}
        {stats && stats.taskTotal > 0 && <p className="hm-stat">{t("home.monthLine", { done: stats.doneTotal, total: stats.taskTotal, n: stats.streak })}</p>}
        <div className="hm-head">{MON_FIRST.map((d, i) => <span key={d} className={i === 5 ? "sat" : i === 6 ? "sun" : ""}>{fmt.weekdayShort(d)}</span>)}</div>
        <div className="hm-grid">
          {cells.map((d, i) => {
            if (d === null) return <div key={i} className="hm-cell empty" />;
            const date = `${ym}-${String(d).padStart(2, "0")}`;
            const v = data?.days[date];
            const col = i % 7;
            const lv = v ? level(v.done, v.total) : 0;
            return (
              <button key={i} className={`hm-cell${date === sel ? " sel" : ""}${date === today ? " today" : ""}${date > today ? " ahead" : ""}`} onClick={() => setSel(date)}
                aria-label={`${fmt.monthDay(date)}${v && v.total ? ` · ${t("task.count", { done: v.done, total: v.total })}` : ""}`} aria-pressed={date === sel}>
                <span className="stamp">
                  <Blob level={lv} label={v && v.total ? v.done : ""} />
                  {date === sel && lv === 4 && <Confetti key={sel} />}
                </span>
                <span className={`dnum${col === 5 ? " sat" : col === 6 ? " sun" : ""}`}>{d}</span>
                {diaryDays.has(date) && <i className="hm-diary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* the chosen day's side, widest scope first: what is coming, this week, the day, then the long tail (connected tools) */}
      <aside className="hm-side">
        <Upcoming onOpen={onSchedule} />
        <GoalList key={`week${periodStartOf("week", sel)}`} scope="week" periodStart={periodStartOf("week", sel)} label={t("goal.week")} />
        <div className="hm-sec">
          <TodoList key={`todo${sel}`} date={sel} google={day?.tasks ?? []} label={isToday ? t("todo.today") : t("home.todosOf", { d: fmt.monthDay(sel) })} />
          {!isToday && day && day.eventList.length > 0 && (
            <ul className="events">
              {day.eventList.map((e, i) => <li key={i}><time>{e.time ?? t("common.allDay")}</time>{e.title || t("common.untitled")}</li>)}
            </ul>
          )}
        </div>
        <section className="hm-sec hm-log" aria-label={isToday ? t("home.logToday") : t("home.logOf", { d: fmt.monthDay(sel) })}>
          <h4>{isToday ? t("home.logToday") : t("home.logOf", { d: fmt.monthDay(sel) })}</h4>
          {kv(t("cal.spent"), daySpent > 0 ? fmt.money(daySpent) : null, () => onOpen("expense"))}
          {kv(t("cmd.t.workout"), dayWos.length ? `${dayWos.length > 1 ? t("wo.times", { n: dayWos.length }) : t(`wo.k.${dayWos[0].kind}` as Key)} ${t("foc.min", { m: woMin })}` : null, () => onOpen("workout"))}
          {kv(t("in.water"), dayWater > 0 ? liters(dayWater) : null, () => onOpen("workout"))}
          {kv(t("in.protein"), dayProtein > 0 ? `${dayProtein}g` : null, () => onOpen("workout"))}
          {kv(t("nav.diary"), emotions.length ? emotions.map((id) => wordText(id, emoLang(locale))).join(", ") : note ? t("home.written") : null, onDiary)}
        </section>
        {work && work.items.length > 0 && (
          <section className="hm-sec workday" aria-label={t("int.workTitle")}>
            <div className="dp-h"><h4>{t("int.workTitle")}</h4><span className="dp-count">{work.items.length}</span></div>
            <WorkList items={work.items} />
          </section>
        )}
      </aside>
    </div>
  );
}
