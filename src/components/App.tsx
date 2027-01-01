"use client";
import type { EventKind } from "@/lib/nativeEvents";
import { Button, IconButton } from "@achievee/ui";
import { Fragment, useEffect, useMemo, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import type { MonthData } from "@/lib/types";
import { computeStats } from "@/lib/stats";
import { addDays, mondayOf } from "@/lib/dates";
import { periodOf, stepPeriod, type StartOverrides } from "@/lib/period";
import { browserTz, todayStr } from "@/lib/clientTime";
import { type Tab, TABS } from "@/lib/commandBar";
import MobileTabBar from "./MobileTabBar";
import CalendarView from "./CalendarView";
import StatsView from "./StatsView";
import DiaryView from "./DiaryView";
import RoadmapView from "./RoadmapView";
import MoneyView from "./MoneyView";
import SettingsView from "./SettingsView";
import WorkoutView from "./WorkoutView";
import { DEFAULT_GOALS, type IntakeKind } from "@/lib/intake";
import ScheduleView, { ScheduleBar, type GMode } from "./ScheduleView";
import CommandBar from "./CommandBar";
import QuickAdd, { openQuickAdd } from "./QuickAdd";
import Icon from "./Icon";
import { askConfirm, ConfirmHost } from "./Confirm";
import Logo from "./Logo";
import { useI18n } from "./I18n";
import { type Currency, isCurrency } from "@/lib/i18n";
import { clearPersistedCache, invalidate, prefetch, useApi } from "./useApi";
import { useGoogleReturn } from "./useGoogleReturn";

const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthUrl = (ym: string) => `/api/month?ym=${ym}&tz=${encodeURIComponent(browserTz())}`;

/** "Today" depends on the browser's timezone, so the app only renders on the client (it sits behind login anyway). */
export default function App() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Main /> : <div className="shell" />;
}

function Main() {
  const { t, fmt, currency, setCurrency } = useI18n();
  const { data: session } = useSession();
  const gret = useGoogleReturn(); // ?tab=settings&google=... after Google's consent screen
  const [fromNote] = useState(() => new URLSearchParams(window.location.search).get("open") === "diary"); // the 9 pm reminder opens the diary
  useEffect(() => {
    if (!fromNote) return;
    const u = new URL(window.location.href); u.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", `${u.pathname}${u.search}${u.hash}`);
  }, [fromNote]);
  const [tab, setTab] = useState<Tab>(gret.tab ?? (fromNote ? "diary" : "calendar"));
  const [calFocus, setCalFocus] = useState(0);
  const openCalendars = () => { setCalFocus((n) => n + 1); setTab("settings"); }; // bumped by the schedule's "choose calendars": Settings scrolls to its calendar card and opens the list
  const [sel, setSel] = useState(todayStr());
  const [gmode, setGmode] = useState<GMode>("DAY");
  const ym = sel.slice(0, 7);
  const { data: month, error } = useApi<MonthData>(monthUrl(ym));
  const { data: quick } = useApi<{ on: boolean }>("/api/quick");
  const settings = useApi<{ monthStartDay: number; startOverrides?: StartOverrides; currency?: string; workoutGoal: number; intakeGoals: Record<IntakeKind, number> }>("/api/settings");
  const startDay = settings.data?.monthStartDay ?? 1;
  const savedCurrency = settings.data?.currency;
  useEffect(() => { if (isCurrency(savedCurrency) && savedCurrency !== currency) setCurrency(savedCurrency); }, [savedCurrency]); // eslint-disable-line react-hooks/exhaustive-deps -- a choice made on another device
  const overrides = settings.data?.startOverrides ?? {};
  const workoutGoal = settings.data?.workoutGoal ?? 3;
  const intakeGoals = settings.data?.intakeGoals ?? DEFAULT_GOALS;
  const changeIntakeGoal = async (k: IntakeKind, v: number) => {
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(k === "water" ? { waterGoal: v } : { proteinGoal: v }) });
    settings.reload();
  };
  const changeGoal = async (n: number) => {
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workoutGoal: n }) });
    settings.reload();
  };
  const changeOverride = async (month: string, day: number | null) => {
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startOverride: { month, day } }) });
    settings.reload();
    invalidate("/api/trends/money");
  };
  const changeCurrency = async (c: Currency) => {
    setCurrency(c);
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currency: c }) });
    settings.reload();
  };
  const changeStartDay = async (d: number) => {
    await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ monthStartDay: d }) });
    settings.reload();
  };

  // Once this month is on screen, warm the neighbours so month navigation is instant.
  useEffect(() => {
    if (!month) return;
    prefetch(monthUrl(shiftMonth(ym, -1)));
    prefetch(monthUrl(shiftMonth(ym, 1)));
  }, [month, ym]);

  const shift = (n: number) => {
    if (tab === "google" && (gmode === "DAY" || gmode === "WEEK" || gmode === "PLAN")) {
      setSel(addDays(sel, n * (gmode === "DAY" ? 1 : 7)));
      return;
    }
    if (tab === "expense") { setSel(stepPeriod(sel, n, startDay, overrides, todayStr())); return; } // its "month" may start on the 25th
    const next = shiftMonth(ym, n);
    setSel(next === todayStr().slice(0, 7) ? todayStr() : `${next}-01`);
  };
  const stats = useMemo(() => (month?.ym === ym ? computeStats(Object.values(month.days)) : null), [month, ym]);
  const per = periodOf(sel, startDay, overrides);
  // a range wraps only at its dash, never inside "10월 24일"
  const range = (from: string, to: string) => <><span className="nb">{fmt.monthDay(from)}</span> – <span className="nb">{fmt.monthDay(to)}</span></>;
  const title = tab === "settings" ? t("nav.settings") : tab === "roadmap" ? t("nav.roadmap")
    : tab === "expense" && (startDay > 1 || Object.keys(overrides).length > 0) ? range(per.from, addDays(per.to, -1))
    // the schedule's arrows step a day or a week there, so the title names that day or week, not the month
    : tab === "google" && gmode === "DAY" ? fmt.full(sel)
    : tab === "google" && (gmode === "WEEK" || gmode === "PLAN") ? range(mondayOf(sel), addDays(mondayOf(sel), 6))
    : fmt.monthYear(ym);

  useEffect(() => { if (tab !== "settings") gret.dismiss(); }, [tab, gret.dismiss]); // the message is shown once, then it is gone

  const go = (next: Tab, date?: string) => {
    setTab(next);
    if (date) setSel(date);
  };
  // the Log tab's "Upcoming" strip: a row opens its day, "see all" the list
  // a new own event starts as a plan block; from Upcoming's "add", as an appointment
  const [newKind, setNewKind] = useState<EventKind>("plan");
  const openSchedule = (date: string, mode: GMode, kind: EventKind = "plan") => {
    setGmode(mode); setNewKind(kind);
    go("google", date);
  };
  useEffect(() => { if (tab !== "google") setNewKind("plan"); }, [tab]);
  // "plan next week": the schedule's plan mode on the coming week (from the schedule's header or the weekly review)
  const openPlan = () => {
    setGmode("PLAN");
    go("google", addDays(mondayOf(todayStr()), 7));
    window.scrollTo({ top: 0 });
  };

  const deleteData = async () => {
    if (!(await askConfirm({ title: t("set.deleteTitle"), detail: t("set.deleteDetail"), ack: t("set.deleteAck") }))) return;
    const r = await fetch("/api/account", { method: "DELETE" });
    if (r.ok) { clearPersistedCache(); signOut(); }
  };

  return (
    <div className="shell">
      {/* in the app added to an iPhone's home screen: a solid band at the top that iOS paints the status bar with, instead of blurring the page there */}
      <div className="topfill" aria-hidden />
      <aside className="side">
        {/* the logo goes home, to today */}
        <button type="button" className="brand brand-home" aria-label={t("nav.calendar")} onClick={() => { setTab("calendar"); setSel(todayStr()); window.scrollTo({ top: 0 }); }}><Logo height={24} /></button>
        {quick?.on && <button type="button" className="side-rec" onClick={openQuickAdd}><Icon name="edit" size={18} /><span>{t("qa.side")}</span></button>}
        <nav className="nav">
          {TABS.map((tb) => (
            <Fragment key={tb.key}>
              {/* the groups of the phone's tab bar: daily four, then the "more" pages, then account */}
              {(tb.key === "workout" || tb.key === "settings") && <hr className="nav-sep" />}
              <button className={tab === tb.key ? "on" : ""} onClick={() => setTab(tb.key)}>
                <Icon name={tb.icon} /><span>{t(tb.label)}</span>
              </button>
            </Fragment>
          ))}
        </nav>
        <div className="account">
          {session?.user?.email && <small className="muted who" title={session.user.email}>{session.user.email}</small>}
        </div>
      <MobileTabBar tab={tab} setTab={setTab} />
      </aside>
      <ConfirmHost />

      <main className={`page t-${tab}${tab === "google" ? " sched-page" : ""}`}>
        <header className={`pagehead${tab === "google" ? " sched-head" : ""}`}>
          <h1>{title}</h1>
          {tab === "google" && <ScheduleBar mode={gmode} setMode={setGmode} onCalendars={openCalendars} onPlan={openPlan} />}
          <div className="row gap-2">
            <CommandBar go={go} />
            {tab !== "settings" && tab !== "roadmap" && (
              <div className="datenav" role="group">
                <IconButton label={t("common.prev")} icon={<Icon name="left" />} type="submit" onClick={() => shift(-1)} />
                <Button type="submit" onClick={() => setSel(todayStr())}>{t("common.today")}</Button>
                <IconButton label={t("common.next")} icon={<Icon name="right" />} type="submit" onClick={() => shift(1)} />
              </div>
            )}
          </div>
        </header>
        <div className="pagebody">
        {error && <p className="error">{t("common.loadFail")}</p>}
        {tab === "calendar" && <CalendarView ym={ym} month={month} stats={stats} sel={sel} setSel={setSel} onDiary={() => setTab("diary")} onSchedule={openSchedule} onOpen={setTab} />}
        {tab === "stats" && <StatsView stats={stats} month={month} sel={sel} startDay={startDay} goal={workoutGoal} />}
        {tab === "diary" && <DiaryView ym={ym} sel={sel} setSel={setSel} onPlan={openPlan} />}
        {tab === "google" && <ScheduleView sel={sel} setSel={setSel} mode={gmode} setMode={setGmode} newKind={newKind} onCalendars={openCalendars} />}
        {tab === "settings" && <SettingsView user={session?.user} currency={currency} onCurrency={changeCurrency} startDay={startDay} onStartDay={changeStartDay} workoutGoal={workoutGoal} onWorkoutGoal={changeGoal} intakeGoals={intakeGoals} onIntakeGoal={changeIntakeGoal} googleReturn={gret.result} calFocus={calFocus} onSignOut={() => { clearPersistedCache(); signOut(); }} onDelete={deleteData} />}
        {tab === "workout" && <WorkoutView sel={sel} setSel={setSel} goal={workoutGoal} onGoal={changeGoal} intakeGoals={intakeGoals} onIntakeGoal={changeIntakeGoal} />}
        {tab === "roadmap" && <RoadmapView onOpen={setTab} />}
        {tab === "expense" && <MoneyView sel={sel} setSel={setSel} startDay={startDay} overrides={overrides} onOverride={changeOverride} />}
        </div>
        <QuickAdd fab={tab !== "diary"} />
      </main>
    </div>
  );
}
