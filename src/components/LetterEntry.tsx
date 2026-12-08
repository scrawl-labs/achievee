"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Growth } from "@/lib/growth";
import { METRICS } from "@/lib/growth";
import { addMonths } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";
import MallowLetter, { letterReadKey } from "./MallowLetter";
import { usePrefetchBori } from "./EmotionBuddy";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";

const HOME_DAYS = 7; // the home card shows during the first week of a month

/** Whether Mallow can write letters here (the same switch as quick log and reading the diary). */
const useLettersOn = () => useApi<{ on: boolean }>("/api/quick").data?.on === true;

function Opener({ ym, open, setOpen }: { ym: string; open: boolean; setOpen: (v: boolean) => void }) {
  return open ? createPortal(<MallowLetter ym={ym} onClose={() => setOpen(false)} />, document.body) : null;
}

/** In Stats, under a past month's growth: "Mallow's November letter". */
export function LetterButton({ ym }: { ym: string }) {
  const { t, fmt } = useI18n();
  const on = useLettersOn();
  const [open, setOpen] = useState(false);
  if (!on || ym >= todayStr().slice(0, 7)) return null;
  return (
    <>
      <button type="button" className="ml-btn" onClick={() => setOpen(true)}>
        <img src="/mallow/mallow.webp" alt="" width={32} height={32} /><span>{t("letter.open", { m: fmt.month(ym) })}</span><i aria-hidden="true">›</i>
      </button>
      <Opener ym={ym} open={open} setOpen={setOpen} />
    </>
  );
}

/** On home, in the first week of a month: Mallow has brought last month's letter (until it has been read). */
export function LetterCard() {
  const { t, fmt } = useI18n();
  const today = todayStr();
  const early = Number(today.slice(8, 10)) <= HOME_DAYS;
  const ym = addMonths(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const on = useLettersOn();
  const g = useApi<Growth>(early && on ? `/api/growth?ym=${ym}` : null).data;
  const [read, setRead] = useState(true);
  useEffect(() => { try { setRead(localStorage.getItem(letterReadKey(ym)) === "1"); } catch { setRead(false); } }, [ym]);
  const [open, setOpen] = useState(false);
  const close = (v: boolean) => { setOpen(v); if (!v) try { setRead(localStorage.getItem(letterReadKey(ym)) === "1"); } catch { /* storage blocked */ } };
  const had = g?.ym === ym && METRICS.some((m) => g.months[g.months.length - 1][m] > 0);
  if (!early || !on || !had || (read && !open)) return null;
  return (
    <>
      <button type="button" className="ml-card" onClick={() => setOpen(true)}>
        <span className="ml-card-art"><img src="/mallow/mallow.webp" alt="" width={56} height={56} /></span>
        <span className="ml-card-txt"><b>{t("letter.card", { m: fmt.month(ym) })}</b><small>{t("letter.cardSub")}</small></span>
        <span className="ml-card-go">{t("letter.read")}</span>
      </button>
      <Prefetch />
      <Opener ym={ym} open={open} setOpen={close} />
    </>
  );
}

function Prefetch() { usePrefetchBori(); return null; }
