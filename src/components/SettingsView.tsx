"use client";
import { Field, Select } from "@achievee/ui";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GOAL_RANGE, type IntakeKind } from "@/lib/intake";
import { CURRENCIES, INTL_TAG, type Currency } from "@/lib/i18n";
import type { GoogleReturn } from "@/lib/googleStatus";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import LanguageSelect from "./LanguageSelect";
import ThemeSelect from "./ThemeSelect";
import ReminderToggle from "./ReminderToggle";
import GoogleConnectCard from "./GoogleConnectCard";
import { useGoogleStatus } from "./useGoogleStatus";
import { Panel } from "./Dash";
import Icon from "./Icon";

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

/** A number the person can type and commit with Enter or by leaving the field; ignored when it is outside the allowed range. */
function GoalInput({ value, range, unit, onSave, label }: { value: number; range: [number, number]; unit: string; onSave: (n: number) => void; label: string }) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const n = Number(draft);
    if (Number.isInteger(n) && n >= range[0] && n <= range[1] && n !== value) onSave(n);
    else setDraft(String(value));
  };
  return (
    <Field className="set-num" type="number" inputMode="numeric" aria-label={`${label} (${unit})`} value={draft} min={range[0]} max={range[1]}
      onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
  );
}

/** Settings / my page: account, reminder, look, goals and basics, connections, about. Every control saves as soon as it changes. */
export default function SettingsView({ user, currency, onCurrency, startDay, onStartDay, workoutGoal, onWorkoutGoal, intakeGoals, onIntakeGoal, googleReturn, calFocus, onSignOut, onDelete }: {
  user?: { name?: string | null; email?: string | null; image?: string | null };
  currency: Currency; onCurrency: (c: Currency) => void;
  startDay: number; onStartDay: (d: number) => void;
  workoutGoal: number; onWorkoutGoal: (n: number) => void;
  intakeGoals: Record<IntakeKind, number>; onIntakeGoal: (k: IntakeKind, v: number) => void;
  googleReturn: GoogleReturn | null; // just back from Google's consent screen: the card says how it went
  calFocus: number; // > 0: opened from the schedule's "choose calendars", so go to the card with its list open
  onSignOut: () => void; onDelete: () => void;
}) {
  const { t, locale } = useI18n();
  const names = new Intl.DisplayNames(INTL_TAG[locale], { type: "currency" });
  const { data: words } = useApi<{ id: string }[]>("/api/emotions");
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const initial = (user?.name || user?.email || "?").trim().slice(0, 1).toUpperCase();
  const { status: google } = useGoogleStatus();
  const calRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (calFocus > 0 || googleReturn) calRef.current?.scrollIntoView({ block: "start" });
  }, [calFocus, googleReturn]);

  const row = (label: React.ReactNode, help: React.ReactNode, control: React.ReactNode, key?: string) => (
    <div className="sx-row" key={key}><div><b>{label}</b>{help && <small>{help}</small>}</div>{control}</div>
  );
  const chev = <Icon name="right" size={16} />;

  return (
    <div className="settings st sx">
      <div className="sx-col">
        <section className="st-panel sx-me">
          <div className="set-avatar" aria-hidden="true">{user?.image ? <img src={user.image} alt="" referrerPolicy="no-referrer" /> : initial}</div>
          <div className="set-who">
            <b>{user?.name || user?.email || ""}</b>
            {user?.name && user?.email && <small className="muted">{user.email}</small>}
            {words && words.length > 0 && <small className="muted">{t("set.vocab", { n: words.length })}</small>}
          </div>
          <button type="button" className="st-btn" onClick={onSignOut}>{t("account.signOut")}</button>
        </section>

        <Panel className="sx-card" title={t("set.notify")}>
          {row(t("set.reminder"), t("set.reminderDesc"), <ReminderToggle variant="switch" />)}
        </Panel>

        <Panel className="sx-card" title={t("set.look")}>
          {row(t("account.language"), null, <LanguageSelect size="md" className="set-select" />)}
          {row(t("theme.label"), null, <ThemeSelect size="md" className="set-select" />)}
        </Panel>

        <section ref={calRef} className="sx-calwrap">
          <Panel className="sx-card set-cal" title={t("set.calendar")}>
            <GoogleConnectCard status={google} notice={googleReturn} openList={calFocus > 0} />
          </Panel>
        </section>
      </div>

      <div className="sx-col">
        <Panel className="sx-card" title={t("set.goals")}>
          {row(t("set.currency"), t("set.currencyNote"),
            <Select className="set-select" value={currency} aria-label={t("set.currency")} onChange={(e) => onCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{names.of(c) ?? c}</option>)}
            </Select>)}
          {row(t("set.startDay"), t("set.startHint"),
            <Select className="set-select" value={startDay} aria-label={t("set.startDay")} onChange={(e) => onStartDay(Number(e.target.value))}>
              {DAYS.map((d) => <option key={d} value={d}>{t("inc.day", { n: d })}</option>)}
            </Select>)}
          {row(t("set.workoutGoal"), null,
            <Select className="set-select" value={workoutGoal} aria-label={t("set.workoutGoal")} onChange={(e) => onWorkoutGoal(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{t("set.perWeek", { n })}</option>)}
            </Select>)}
          {row(t("set.water"), null, <span className="sx-unit"><GoalInput key={`w${intakeGoals.water}`} value={intakeGoals.water} range={GOAL_RANGE.water} unit="ml" label={t("set.water")} onSave={(n) => onIntakeGoal("water", n)} /><small>ml</small></span>)}
          {row(t("set.protein"), null, <span className="sx-unit"><GoalInput key={`p${intakeGoals.protein}`} value={intakeGoals.protein} range={GOAL_RANGE.protein} unit="g" label={t("set.protein")} onSave={(n) => onIntakeGoal("protein", n)} /><small>g</small></span>)}
        </Panel>

        <Panel className="sx-card sx-links" title={t("set.about")}>
          <Link className="sx-row" href="/privacy"><b>{t("legal.privacy")}</b>{chev}</Link>
          <Link className="sx-row" href="/terms"><b>{t("legal.terms")}</b>{chev}</Link>
          {contact && <a className="sx-row" href={`mailto:${contact}`}><b>{t("set.contact")}</b>{chev}</a>}
        </Panel>

        <Panel className="sx-card sx-danger" title={t("set.danger")}>
          {row(t("account.delete"), t("set.deleteDesc"), <button type="button" className="st-btn sx-del" onClick={onDelete}>{t("set.deleteBtn")}</button>)}
        </Panel>
      </div>
    </div>
  );
}
