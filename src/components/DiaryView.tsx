"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "./I18n";
import { useApi } from "./useApi";
import DatePicker from "./DatePicker";
import WeeklyReview from "./WeeklyReview";
import EmotionPicker from "./EmotionPicker";
import EmotionDictionary from "./EmotionDictionary";
import EmotionStats from "./EmotionStats";
import BoriFab from "./BoriFab";
import { Button, Paper, SaveStatus, Tabs, Tag, TagRow } from "@achievee/ui";
import { useWide } from "./useWide";
import { emoLang, wordText } from "@/lib/emotions";
import { dow, mondayOf } from "@/lib/dates";
import { todayStr } from "@/lib/clientTime";

type Row = { date: string; mood: string | null; body: string; emotions?: string[] };
const moodOf = (v: string | null) => (Number(v) > 0 ? Number(v) : null);

type Props = { ym: string; sel: string; setSel: (d: string) => void };

function DayDiary({ ym, sel, setSel }: Props) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const { data, reload } = useApi<Row[]>(`/api/diary?ym=${ym}`);
  const rows = useMemo(() => (data ?? []).map((x) => ({ ...x, mood: moodOf(x.mood) })), [data]);
  const [mood, setMood] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [emotions, setEmotions] = useState<string[]>([]);
  const [hadEmotions, setHadEmotions] = useState(false);
  const [saved, setSaved] = useState(true);
  const wide = useWide(861);
  const [writing, setWriting] = useState(false); // phones: the editor is a full-screen sheet, opened from the day's card

  // load the day's entry; after a save the list reloads, but what is being typed stays as it is
  const shownDay = useRef<string | null>(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (shownDay.current === sel && dirty.current) return;
    if (shownDay.current === sel && !data) return;
    shownDay.current = sel;
    const r = rows.find((x) => x.date === sel);
    setMood(r?.mood ?? null); setBody(r?.body ?? ""); setEmotions(r?.emotions ?? []); setHadEmotions((r?.emotions?.length ?? 0) > 0); setSaved(true);
  }, [sel, rows, data]);

  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  type Entry = { date: string; mood: string | null; body: string; emotions: string[] };
  // what is on screen, for the day it belongs to (not the newly picked day while switching)
  const entry = (): Entry => ({ date: shownDay.current ?? sel, mood: emotions.length || hadEmotions ? null : mood ? String(mood) : null, body, emotions });
  const pending = useRef<Entry | null>(null);
  useEffect(() => { if (dirty.current) pending.current = entry(); }); // eslint-disable-line react-hooks/exhaustive-deps -- refreshed after every render
  const put = (e: Entry) => fetch("/api/diary", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e) }).then((r) => r.ok, () => false);
  const edits = useRef(0); // counts keystrokes and word changes, so a save that finishes mid-typing does not mark the newer text as saved
  const save = async () => {
    const at = edits.current;
    setState("saving");
    if (!(await put(entry()))) { setState("failed"); return; }
    setState("idle");
    if (edits.current !== at) return; // more was typed meanwhile: the next autosave sends it
    dirty.current = false; pending.current = null; setSaved(true);
    await reload();
  };
  const edit = () => { edits.current += 1; dirty.current = true; setSaved(false); };
  // saves on its own a moment after typing stops (no Save button)
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    if (saved) return;
    const id = window.setTimeout(() => { void saveRef.current(); }, 900);
    return () => window.clearTimeout(id);
  }, [saved, body, emotions]);
  // leaving the day or the page with something unsaved: save that day's text right away
  useEffect(() => () => {
    const e = pending.current;
    if (!dirty.current || !e) return;
    dirty.current = false; pending.current = null;
    void put(e).then(() => reload());
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps -- runs when the day changes


  const today = todayStr();
  const editor = (
    <section className={`panel diary-editor${wide ? "" : " sheet"}`} aria-label={fmt.full(sel)}>
      {wide ? <DatePicker value={sel} onChange={setSel} marksUrl={(m) => `/api/diary?ym=${m}`} /> : (
        <div className="sheet-head"><b>{fmt.full(sel)}</b><Button variant="primary" type="button" onClick={async () => { if (!saved) await save(); setWriting(false); }}>{t("diary.done")}</Button></div>
      )}
      <EmotionPicker value={emotions} onChange={(v) => { setEmotions(v); edit(); }} />
      <Paper aria-label={t("nav.diary")} placeholder={t("diary.placeholder")} value={body} onChange={(e) => { setBody(e.target.value); edit(); }} autoFocus={!wide} />
      <SaveStatus count={t("diary.chars", { n: [...body].length })} state={state === "failed" ? "failed" : state === "saving" || !saved ? "saving" : "saved"}
        labels={{ saved: t("wk.saved"), saving: t("diary.saving"), retry: t("diary.retry") }} onRetry={save} />
    </section>
  );
  const month = <DiaryMonth ym={ym} rows={rows} sel={sel} onPick={(d) => { setSel(d); if (!wide) window.scrollTo({ top: 0, behavior: "smooth" }); }} />;
  const fab = <BoriFab beforeOpen={saved ? undefined : save} onSaved={() => { setSel(todayStr()); void reload(); }} />;

  // wide screens: the editor and, beside it, the month (a calendar and one line per entry)
  if (wide) return <div className="two wide-left">{editor}{fab}<aside className="diary-side">{month}</aside></div>;

  // phones: the chosen day as one card (open it to write), then the month; the editor opens over everything
  const has = body.trim() !== "" || emotions.length > 0;
  return (
    <div className="diary-phone">
      <section className="diary-day">
        <h3>{sel === today ? t("diary.today") : fmt.full(sel)}</h3>
        {emotions.length > 0 && <TagRow>{emotions.map((id) => <Tag key={id}>{wordText(id, lang)}</Tag>)}</TagRow>}
        {body.trim() ? <p className="diary-pre">{body}</p> : !has && <p className="muted">{sel === today ? t("diary.placeholder") : t("diary.empty")}</p>}
        <Button variant="primary" type="button" className="diary-open" onClick={() => setWriting(true)}>{has ? t("diary.continue") : t("diary.write")}</Button>
      </section>
      {fab}
      {month}
      {writing && editor}
    </div>
  );
}

/** The month at a glance: which days have an entry (a calendar) and one line per entry; picking one shows that day. */
function DiaryMonth({ ym, rows, sel, onPick }: { ym: string; rows: { date: string; mood: number | null; body: string; emotions?: string[] }[]; sel: string; onPick: (d: string) => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const [all, setAll] = useState(false);
  useEffect(() => { setAll(false); }, [ym]);
  const today = todayStr();
  const first = `${ym}-01`;
  const lead = (dow(first) + 6) % 7;
  const count = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate();
  const written = new Set(rows.filter((r) => r.body.trim() || (r.emotions?.length ?? 0) > 0).map((r) => r.date));
  const list = [...rows].filter((r) => written.has(r.date)).sort((a, b) => b.date.localeCompare(a.date));
  const shown = all ? list : list.slice(0, 5);
  return (
    <section className="diary-month" aria-label={fmt.monthYear(ym)}>
      <div className="dm-head"><h3>{fmt.monthYear(ym)}</h3><small>{t("diary.monthCount", { n: list.length })}</small></div>
      <div className="dm-grid">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d} className="dm-wd">{fmt.weekdayShort(d)}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button key={date} type="button" className={`dm-day${date === sel ? " sel" : ""}${date === today ? " today" : ""}${written.has(date) ? " has" : ""}`}
              aria-label={fmt.full(date)} aria-pressed={date === sel} onClick={() => onPick(date)}>
              <span>{i + 1}</span>
            </button>
          );
        })}
      </div>
      {list.length > 0 && (
        <ul className="dm-list">
          {shown.map((r) => (
            <li key={r.date}>
              <button type="button" className={r.date === sel ? "sel" : ""} onClick={() => onPick(r.date)}>
                <span className="dm-top"><b>{fmt.monthDay(r.date)}</b><small>{fmt.weekdayShort(dow(r.date))}</small>
                  {r.emotions && r.emotions.length > 0 && <em>{r.emotions.map((id) => wordText(id, lang)).join(" · ")}</em>}</span>
                {r.body.trim() && <span className="dm-line">{r.body.trim().split("\n")[0]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!all && list.length > shown.length && <Button className="dm-more" type="button" onClick={() => setAll(true)}>{t("diary.more", { n: list.length - shown.length })}</Button>}
    </section>
  );
}

/** Diary tab: the daily diary, plus a Sunday weekly review (a nudge card appears on Sundays until it is written). */
export default function DiaryView(props: Props) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"day" | "week" | "dict" | "stats">("day");
  const today = todayStr();
  const isSunday = dow(today) === 0;
  const thisWeek = useApi<{ saved?: boolean }>(isSunday ? `/api/review?week=${mondayOf(today)}` : null).data;
  const nudge = mode === "day" && isSunday && thisWeek && !thisWeek.saved;
  return (
    <>
      <div className="sechead">
        <Tabs value={mode} onChange={setMode} items={[{ value: "day", label: t("nav.diary") }, { value: "week", label: t("wk.tab") }, { value: "stats", label: t("emo.statsTab") }, { value: "dict", label: t("emo.dictTab") }]} />
      </div>
      {nudge && (
        <div className="nudge">
          <div><b>{t("wk.sundayTitle")}</b><small>{t("wk.sundaySub")}</small></div>
          <Button variant="primary" onClick={() => { props.setSel(today); setMode("week"); }}>{t("wk.write")}</Button>
        </div>
      )}
      {mode === "day" ? <DayDiary {...props} /> : mode === "week" ? <WeeklyReview sel={props.sel} setSel={props.setSel} /> : mode === "stats" ? <EmotionStats ym={props.ym} /> : <EmotionDictionary />}
    </>
  );
}
