"use client";
import { useEffect, useState } from "react";
import type { GoogleCalendar } from "@/lib/calendarSources";
import { useI18n } from "./I18n";
import Icon from "./Icon";
import { invalidate, loadedAt, useApi } from "./useApi";
import { useGoogleStatus } from "./useGoogleStatus";

/**
 * Beside the day grid, once Google is connected: when its events were last loaded and a way to load them again,
 * how many of the Google calendars are shown (opens the choice in Settings), and a link to Google Calendar itself.
 */
export default function GoogleSide({ onCalendars }: { onCalendars?: () => void }) {
  const { t } = useI18n();
  const { status } = useGoogleStatus();
  const on = status === "connected";
  const { data: cals } = useApi<{ calendars: GoogleCalendar[]; hidden: string[] }>(on ? "/api/integrations/google/calendars" : null);
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 30_000); return () => window.clearInterval(id); }, []);
  if (!on) return null;

  const at = loadedAt("/api/events");
  const mins = at === null ? null : Math.floor((Date.now() - at) / 60_000);
  const when = mins === null ? null : mins < 1 ? t("g.loadedNow") : mins < 60 ? t("g.loadedMin", { n: mins }) : t("g.loadedHour", { n: Math.floor(mins / 60) });
  const refresh = () => {
    setBusy(true);
    invalidate("/api/events"); invalidate("/api/month"); // Google events, and Google tasks with the month
    window.setTimeout(() => setBusy(false), 1200);
  };
  const list = Array.isArray(cals?.calendars) ? cals.calendars : [], hidden = cals?.hidden ?? [];
  const total = list.length, shown = list.filter((c) => !hidden.includes(c.id)).length;

  return (
    <section className="gside" aria-label={t("g.side")}>
      <div className="mini-head">
        <b>{t("g.side")}</b>
        <button type="button" className="gside-ref" onClick={refresh} disabled={busy} aria-busy={busy}><Icon name="refresh" size={14} />{t("g.refresh")}</button>
      </div>
      {when && <small className="gside-when">{when}</small>}
      {onCalendars && (
        <button type="button" className="gside-row" onClick={onCalendars}>
          <span>{t("gc.cals")}</span><em>{total > 0 && t("g.calsOf", { n: shown, total })}<Icon name="right" size={14} /></em>
        </button>
      )}
      <a className="gside-row" href="https://calendar.google.com/calendar/u/0/r" target="_blank" rel="noreferrer">
        <span>{t("g.open")}</span><em><Icon name="external" size={14} /></em>
      </a>
    </section>
  );
}
