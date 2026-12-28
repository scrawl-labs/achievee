"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "./I18n";
import { invalidate, useApi } from "./useApi";
import DatePicker from "./DatePicker";
import WeeklyReview from "./WeeklyReview";
import EmotionPicker from "./EmotionPicker";
import EmotionDictionary from "./EmotionDictionary";
import EmotionStats from "./EmotionStats";
import BoriFab from "./BoriFab";
import MallowRead from "./MallowRead";
import { Button, Paper, SaveStatus, Tabs, Tag, TagRow } from "@achievee/ui";
import { useWide } from "./useWide";
import { emoLang, wordText } from "@/lib/emotions";
import { addDays, addMonths, dow, monthEnd, mondayOf } from "@/lib/dates";
import { mainFamily } from "@/lib/emotionWhy";
import { Flower } from "./EmoFlower";
import { todayStr } from "@/lib/clientTime";

type Row = { date: string; mood: string | null; body: string; emotions?: string[] };
const moodOf = (v: string | null) => (Number(v) > 0 ? Number(v) : null);

type Props = { ym: string; sel: string; setSel: (d: string) => void; onPlan?: () => void };

/** Recent entries listed beside the editor on wide screens. */
const RECENT = 4;

/**
 * Wide screens, beside the editor: the month as flowers in each day's feeling (tap one to open that day),
 * then the last few entries with their words and first lines. The text column stays a comfortable width; this fills the rest.
 */
function DiarySide({ rows, sel, setSel, onAll }: { rows: readonly Row[]; sel: string; setSel: (d: string) => void; onAll: () => void }) {
  const { t, fmt, locale } = useI18n();
  const lang = emoLang(locale);
  const today = todayStr();
  // the recent list reaches into last month early in a month
  const thisYm = today.slice(0, 7), prevYm = addMonths(`${thisYm}-01`, -1).slice(0, 7);
  const cur = useApi<Row[]>(`/api/diary?ym=${thisYm}`).data, prev = useApi<Row[]>(`/api/diary?ym=${prevYm}`).data;
  const written = (r: Row) => r.body.trim() !== "" || (r.emotions?.length ?? 0) > 0;
  const byDay = new Map(rows.filter(written).map((r) => [r.date, r]));
  const first = `${sel.slice(0, 7)}-01`, last = monthEnd(first);
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const lead = (dow(first) + 6) % 7; // weeks start on Monday
  const recent = [...new Map([...(prev ?? []), ...(cur ?? [])].map((r) => [r.date, r])).values()].filter((r) => written(r) && r.date <= today && r.date !== sel)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  return (
    <aside className="diary-side">
      <section>
        <div className="ds-head"><h3>{t("diary.monthOf", { m: fmt.monthShort(sel.slice(0, 7)) })}</h3>{byDay.size > 0 && <small>{t("diary.daysWritten", { n: byDay.size })}</small>}</div>
        <div className="ds-week" aria-hidden="true">{[1, 2, 3, 4, 5, 6, 0].map((w) => <span key={w} className={w === 6 ? "sat" : w === 0 ? "sun" : undefined}>{fmt.weekdayShort(w)}</span>)}</div>
        <div className="ds-cal">
          {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
          {days.map((d) => {
            const r = byDay.get(d), fam = r?.emotions?.length ? mainFamily(r.emotions) : null;
            return (
              <button key={d} type="button" className={`${d === sel ? "on" : ""}${d > today ? " later" : ""}${r ? " has" : ""}`} aria-pressed={d === sel} aria-label={fmt.full(d)} onClick={() => setSel(d)}>
                <Flower fam={fam} size={36} /><b>{Number(d.slice(8))}</b>
              </button>
            );
          })}
        </div>
      </section>
      {recent.length > 0 && (
        <section>
          <div className="ds-head"><h3>{t("diary.recent")}</h3><button type="button" className="ds-all" onClick={onAll}>{t("diary.seeAll")} ›</button></div>
          {recent.map((r) => (
            <button key={r.date} type="button" className="ds-entry" onClick={() => setSel(r.date)}>
              <span className="ds-top"><b>{fmt.shortDay(r.date)}</b>{(r.emotions ?? []).slice(0, 3).map((id) => <Tag key={id}>{wordText(id, lang)}</Tag>)}</span>
              {r.body.trim() && <span className="ds-line">{r.body.trim()}</span>}
            </button>
          ))}
        </section>
      )}
    </aside>
  );
}

function DayDiary({ ym, sel, setSel, onAll }: Props & { onAll: () => void }) {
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
      {wide ? <DatePicker plain value={sel} onChange={setSel} marksUrl={(m) => `/api/diary?ym=${m}`} /> : (
        <div className="sheet-head"><b>{fmt.full(sel)}</b><Button variant="primary" type="button" onClick={async () => { if (!saved) await save(); setWriting(false); }}>{t("diary.done")}</Button></div>
      )}
      <EmotionPicker value={emotions} onChange={(v) => { setEmotions(v); edit(); }} />
      <Paper aria-label={t("nav.diary")} placeholder={t("diary.placeholder")} value={body} onChange={(e) => { setBody(e.target.value); edit(); }} autoFocus={!wide} />
      <MallowRead key={sel} text={body} value={emotions} onChange={(v) => { setEmotions(v); edit(); }} />
      <SaveStatus count={t("diary.chars", { n: [...body].length })} state={state === "failed" ? "failed" : state === "saving" || !saved ? "saving" : "saved"}
        labels={{ saved: t("wk.saved"), saving: t("diary.saving"), retry: t("diary.retry") }} onRetry={save} />
    </section>
  );
  // Mallow's question game is for the days you don't know what to write: it shows only while today's page is empty
  const has = body.trim() !== "" || emotions.length > 0;
  const fab = sel === today && !has && <BoriFab beforeOpen={saved ? undefined : save} onSaved={() => { setSel(todayStr()); void reload(); }} />;

  // wide screens: the editor alone; its date picker (with written days marked) is how you move between days
  if (wide) return <div className="diary-wide">{editor}<DiarySide rows={data ?? []} sel={sel} setSel={setSel} onAll={onAll} />{fab}</div>;

  // phones: the date picker (written days marked), then the chosen day as one card (open it to write); the editor opens over everything
  return (
    <div className="diary-phone">
      <DatePicker value={sel} onChange={setSel} marksUrl={(m) => `/api/diary?ym=${m}`} />
      <section className="diary-day" aria-label={fmt.full(sel)}>
        {emotions.length > 0 && <TagRow>{emotions.map((id) => <Tag key={id}>{wordText(id, lang)}</Tag>)}</TagRow>}
        {body.trim() ? <p className="diary-pre">{body}</p> : !has && <p className="muted">{sel === today ? t("diary.placeholder") : t("diary.empty")}</p>}
        <Button variant="primary" type="button" className="diary-open" onClick={() => setWriting(true)}>{has ? t("diary.continue") : t("diary.write")}</Button>
      </section>
      {fab}
      {writing && editor}
    </div>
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
  // from a drawn word in the dictionary: put the word on today's page (if there is room) and open today's diary
  const writeWith = async (id: string) => {
    const day = todayStr();
    await fetch("/api/diary/emotions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: day, emotions: [id] }) }).catch(() => null);
    invalidate("/api/diary"); invalidate("/api/emotions");
    props.setSel(day); setMode("day"); window.scrollTo({ top: 0 });
  };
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
      {mode === "day" ? <DayDiary {...props} onAll={() => setMode("stats")} /> : mode === "week" ? <WeeklyReview sel={props.sel} setSel={props.setSel} onPlan={props.onPlan} /> : mode === "stats" ? <EmotionStats ym={props.ym} onDict={() => setMode("dict")} /> : <EmotionDictionary onWrite={writeWith} />}
    </>
  );
}
