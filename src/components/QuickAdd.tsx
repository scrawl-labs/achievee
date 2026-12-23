"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { todayStr } from "@/lib/clientTime";
import { dayLabel } from "@/lib/dayLabel";
import type { Key } from "@/lib/i18n";
import { liters } from "@/lib/intake";
import { QUICK_TEXT_MAX, type QuickItem, type QuickType, saveRequest, undoRequest } from "@/lib/quickAdd";
import Icon from "./Icon";
import { useI18n } from "./I18n";
import { invalidate, useApi } from "./useApi";

const TYPE_LABEL: Record<Exclude<QuickType, "intake">, Key> = {
  todo: "cmd.t.todo", expense: "cmd.t.expense", income: "inc.income", workout: "cmd.t.workout", event: "stats.events",
};
const tagOf = (it: QuickItem): Key => (it.type === "intake" ? (it.kind === "water" ? "in.water" : "in.protein") : TYPE_LABEL[it.type]);
const EXAMPLES: readonly Key[] = ["qa.ex1", "qa.ex2", "qa.ex3"];
const TOAST_MS = 6000;
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

type Saved = NonNullable<ReturnType<typeof undoRequest>>;
type Toast = { n: number; saved: Saved[]; state: "shown" | "undoing" | "undone" | "undoFail" };

/** Opens the quick-log sheet from anywhere (the desktop sidebar's "Log" button). */
export const openQuickAdd = () => window.dispatchEvent(new Event("qa:open"));

/**
 * Quick log: a floating "Log" button on every phone tab (the diary keeps Mallow there; on desktop the sidebar has it). Two steps in one sheet:
 * write a sentence → /api/quick reads it (nothing saved) → "Log these?" with the records → each is saved through
 * its regular endpoint. Then the sheet closes and a toast offers Undo for a few seconds.
 */
export default function QuickAdd({ fab = true }: { fab?: boolean }) {
  const { t, fmt } = useI18n();
  const { data: avail } = useApi<{ on: boolean }>("/api/quick");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(""); // the sentence the preview came from, put back by "Rewrite"
  const [items, setItems] = useState<QuickItem[]>([]);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const confirming = items.length > 0;

  useEffect(() => { if (open && !confirming) box.current?.focus(); }, [open, confirming]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, busy]);
  useEffect(() => {
    if (!toast || toast.state === "undoing") return;
    const id = window.setTimeout(() => setToast(null), toast.state === "shown" ? TOAST_MS : 2500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const show = () => { setErr(""); setOpen(true); };
    window.addEventListener("qa:open", show);
    return () => window.removeEventListener("qa:open", show);
  }, []);

  if (!avail?.on) return null;
  const today = todayStr();
  const words = { today: t("common.today"), yesterday: t("common.yesterday") };

  const start = () => { setErr(""); setOpen(true); };
  const close = () => { if (!busy) setOpen(false); };

  const read = async (raw = text) => {
    const s = raw.trim();
    if (!s || busy) return;
    setBusy("read"); setErr(""); setNote("");
    try {
      const r = await post("/api/quick", { text: s, today });
      if (!r.ok) { setErr(t(r.status === 503 ? "qa.off" : r.status === 429 ? "qa.busy" : "qa.fail")); return; }
      const j = (await r.json()) as { items: QuickItem[]; note: string };
      if (!j.items.length) { setErr(j.note || t("qa.none")); return; }
      setItems(j.items); setNote(j.note); setSent(s); setText("");
    } catch {
      setErr(t("qa.fail"));
    } finally {
      setBusy(null);
    }
  };

  const rewrite = () => { setItems([]); setNote(""); setErr(""); setText(sent); };
  const drop = (i: number) => {
    const rest = items.filter((_, j) => j !== i);
    if (rest.length) setItems(rest); else rewrite();
  };

  const save = async () => {
    if (!items.length || busy) return;
    setBusy("save"); setErr("");
    const saved: Saved[] = [], left: QuickItem[] = [];
    let n = 0;
    for (const it of items) {
      const { url, body } = saveRequest(it);
      const res = await post(url, body).then(async (r) => (r.ok ? ((await r.json()) as { id?: unknown }) : null), () => null);
      const undo = res && undoRequest(it, typeof res.id === "number" ? res.id : null);
      if (!res) left.push(it); else { n++; if (undo) saved.push(undo); }
    }
    setBusy(null);
    if (n) { invalidate("/api/"); setToast({ n, saved, state: "shown" }); }
    if (left.length) { setItems(left); setErr(t("qa.saveFail", { n: left.length })); return; }
    setItems([]); setNote(""); setSent(""); setOpen(false);
  };

  const undo = async () => {
    if (!toast || toast.state !== "shown") return;
    setToast({ ...toast, state: "undoing" });
    const results = await Promise.all(toast.saved.map((u) => (u.body ? post(u.url, u.body) : fetch(u.url, { method: u.method })).then((r) => r.ok, () => false)));
    invalidate("/api/");
    setToast({ ...toast, state: results.every(Boolean) ? "undone" : "undoFail" });
  };

  const title = (it: QuickItem): string => {
    switch (it.type) {
      case "expense": case "income": return fmt.money(it.amount);
      case "workout": return `${t(`wo.k.${it.kind}` as Key)} ${it.minutes}${t("qa.min")}`;
      case "intake": return it.kind === "water" ? liters(it.amount) : `${it.amount}g`;
      default: return it.text;
    }
  };
  const detail = (it: QuickItem): string => {
    const day = dayLabel(it.date, today, fmt, words);
    switch (it.type) {
      case "expense": return [it.text, t(`cat.${it.category}` as Key), day].filter(Boolean).join(" · ");
      case "income": case "workout": return [it.text, day].filter(Boolean).join(" · ");
      case "event": return `${day} · ${clock(it.startMin)}–${clock(it.endMin)}`;
      default: return day;
    }
  };

  return (
    <>
      {fab && (
        <div className={`qa-fab${open ? " hidden" : ""}${toast ? " lifted" : ""}`}>
          <button type="button" className="qa-fab-btn" onClick={start} aria-label={t("qa.open")}>
            <Icon name="edit" size={20} /><span>{t("qa.fab")}</span>
          </button>
        </div>
      )}

      {toast && (
        <div className="qa-toast" role="status">
          <span>{toast.state === "undone" ? t("qa.undone") : toast.state === "undoFail" ? t("qa.undoFail") : t("qa.saved", { n: toast.n })}</span>
          {toast.saved.length > 0 && (toast.state === "shown" || toast.state === "undoing") && (
            <button type="button" onClick={() => void undo()} disabled={toast.state === "undoing"}>{t("qa.undo")}</button>
          )}
        </div>
      )}

      {open && createPortal(
        <div className="qa-dim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <section className={`qa-sheet${confirming ? " confirm" : ""}`} role="dialog" aria-modal="true" aria-labelledby="qa-title">
            <header className="qa-head">
              <h2 id="qa-title">{t(confirming ? "qa.confirm" : "qa.title")}</h2>
              <button type="button" className="qa-x" onClick={close} aria-label={t("common.close")}><Icon name="close" /></button>
            </header>

            {confirming ? (
              <>
                <ul className="qa-items">
                  {items.map((it, i) => (
                    <li key={i} className="qa-item">
                      <span className="qa-tag">{t(tagOf(it))}</span>
                      <div className="qa-main">
                        <strong>{title(it) || t("qa.untitled")}</strong>
                        <small>{detail(it)}</small>
                      </div>
                      <button type="button" className="qa-x" disabled={!!busy} onClick={() => drop(i)}
                        aria-label={t("qa.remove", { text: title(it) })}><Icon name="close" size={18} /></button>
                    </li>
                  ))}
                </ul>
                {note && <p className="qa-note">{note}</p>}
                {err && <p className="qa-err" role="alert">{err}</p>}
                <div className="qa-actions">
                  <button type="button" className="ac-btn" onClick={rewrite} disabled={!!busy}>{t("qa.rewrite")}</button>
                  <button type="button" className="ac-btn ac-btn--primary" onClick={() => void save()} disabled={!!busy}>{t("qa.saveN", { n: items.length })}</button>
                </div>
              </>
            ) : (
              <>
                <form className={`qa-form${busy === "read" ? " reading" : ""}`} onSubmit={(e) => { e.preventDefault(); void read(); }}>
                  <textarea ref={box} rows={2} value={text} maxLength={QUICK_TEXT_MAX} placeholder={t("qa.ph")} aria-label={t("qa.title")}
                    readOnly={busy === "read"} onChange={(e) => { setText(e.target.value); setErr(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void read(); } }} />
                  <button type="submit" className="qa-send" disabled={!text.trim() || !!busy} aria-label={busy === "read" ? t("qa.reading") : t("qa.send")}>
                    {busy === "read" ? <span className="qa-spin" aria-hidden="true" /> : <Icon name="send" size={20} />}
                  </button>
                </form>
                {err ? <p className="qa-err" role="alert">{err}</p> : busy === "read" ? <p className="qa-note">{t("qa.reading")}</p> : (
                  <div className="qa-ex">
                    {EXAMPLES.map((k) => (
                      <button key={k} type="button" onClick={() => { setText(t(k)); box.current?.focus(); }}>{t(k)}</button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
