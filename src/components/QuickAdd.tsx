"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { todayStr } from "@/lib/clientTime";
import { dayLabel } from "@/lib/dayLabel";
import type { Key } from "@/lib/i18n";
import { QUICK_TEXT_MAX, type QuickItem, type QuickType, saveRequest } from "@/lib/quickAdd";
import Icon from "./Icon";
import { useI18n } from "./I18n";
import { invalidate, useApi } from "./useApi";

const TYPE_LABEL: Record<QuickType, Key> = {
  todo: "cmd.t.todo", expense: "nav.expense", income: "inc.income", workout: "nav.workout", event: "stats.events",
};
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * "Log by typing": a floating button on every tab (the diary has Mallow there instead). One sentence goes to
 * /api/quick, which only reads it; the records come back as a preview, and Save sends each through the same
 * endpoint as its regular form. Nothing is saved before Save.
 */
export default function QuickAdd() {
  const { t, fmt } = useI18n();
  const { data: avail } = useApi<{ on: boolean }>("/api/quick");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [items, setItems] = useState<QuickItem[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, busy]);

  if (!avail?.on) return null;
  const today = todayStr();
  const words = { today: t("common.today"), yesterday: t("common.yesterday") };

  const read = async () => {
    const s = text.trim();
    if (!s || busy) return;
    setBusy("read"); setMsg(null); setNote("");
    try {
      const r = await fetch("/api/quick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: s, today }) });
      if (!r.ok) {
        setMsg({ kind: "err", text: t(r.status === 503 ? "qa.off" : r.status === 429 ? "qa.busy" : "qa.fail") });
        return;
      }
      const j = (await r.json()) as { items: QuickItem[]; note: string };
      setItems((prev) => [...prev, ...j.items]);
      setNote(j.note);
      if (j.items.length) setText("");
      else setMsg({ kind: "err", text: j.note || t("qa.none") });
    } catch {
      setMsg({ kind: "err", text: t("qa.fail") });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!items.length || busy) return;
    setBusy("save"); setMsg(null);
    const left: QuickItem[] = [];
    for (const it of items) {
      const { url, body } = saveRequest(it);
      const ok = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok, () => false);
      if (!ok) left.push(it);
    }
    const saved = items.length - left.length;
    if (saved) invalidate("/api/");
    setItems(left); setNote("");
    setMsg(left.length ? { kind: "err", text: t("qa.saveFail", { n: left.length }) } : { kind: "ok", text: t("qa.saved", { n: saved }) });
    setBusy(null);
    box.current?.focus();
  };

  const title = (it: QuickItem): string => {
    switch (it.type) {
      case "expense": case "income": return fmt.money(it.amount);
      case "workout": return `${t(`wo.k.${it.kind}` as Key)} · ${it.minutes}${t("qa.min")}`;
      default: return it.text;
    }
  };
  const detail = (it: QuickItem): string => {
    const day = dayLabel(it.date, today, fmt, words);
    switch (it.type) {
      case "expense": return [day, t(`cat.${it.category}` as Key), it.text].filter(Boolean).join(" · ");
      case "income": case "workout": return [day, it.text].filter(Boolean).join(" · ");
      case "event": return `${day} · ${clock(it.startMin)}–${clock(it.endMin)}`;
      default: return day;
    }
  };

  const close = () => { if (!busy) setOpen(false); };

  return (
    <>
      <div className={`qa-fab${open ? " hidden" : ""}`}>
        <button type="button" className="qa-fab-btn" onClick={() => { setMsg(null); setOpen(true); }} aria-label={t("qa.open")} title={t("qa.open")}>
          <Icon name="chat" size={24} />
        </button>
      </div>
      {open && createPortal(
        <div className="qa-dim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <section className="qa-sheet" role="dialog" aria-modal="true" aria-labelledby="qa-title">
            <header className="qa-head">
              <h2 id="qa-title">{t("qa.title")}</h2>
              <button type="button" className="qa-x" onClick={close} aria-label={t("common.close")}><Icon name="close" /></button>
            </header>

            {items.length > 0 && (
              <ul className="qa-items">
                {items.map((it, i) => (
                  <li key={i} className={`qa-item qa-${it.type}`}>
                    <span className="qa-tag">{t(TYPE_LABEL[it.type])}</span>
                    <div className="qa-main">
                      <strong>{title(it) || t("qa.untitled")}</strong>
                      <small>{detail(it)}</small>
                    </div>
                    <button type="button" className="qa-x" disabled={!!busy} onClick={() => setItems(items.filter((_, j) => j !== i))}
                      aria-label={t("qa.remove", { text: title(it) })}><Icon name="close" size={18} /></button>
                  </li>
                ))}
              </ul>
            )}
            {note && items.length > 0 && <p className="qa-note">{note}</p>}
            {msg && <p className={`qa-msg ${msg.kind}`} role="status">{msg.text}</p>}
            {!items.length && !msg && <p className="qa-hint">{t("qa.hint")}</p>}

            <form className="qa-form" onSubmit={(e) => { e.preventDefault(); void read(); }}>
              <textarea ref={box} rows={2} value={text} maxLength={QUICK_TEXT_MAX} placeholder={t("qa.ph")} aria-label={t("qa.title")}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void read(); } }} />
              <button type="submit" className={`ac-btn${items.length ? "" : " ac-btn--primary"}`} disabled={!text.trim() || !!busy}>
                {busy === "read" ? t("qa.reading") : t("qa.send")}
              </button>
            </form>
            {items.length > 0 && (
              <button type="button" className="ac-btn ac-btn--primary qa-save" onClick={() => void save()} disabled={!!busy}>
                {t("qa.saveN", { n: items.length })}
              </button>
            )}
            <small className="qa-privacy">{t("qa.privacy")}</small>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
