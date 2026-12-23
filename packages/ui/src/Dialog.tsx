import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Asks before something is removed for good. Escape, Cancel and a tap outside keep it; Cancel has focus first.
 * Render it only while open (portal it yourself if it must escape a clipped parent).
 */
export function ConfirmDialog({ title, detail, note, ack, cancelLabel, confirmLabel, onCancel, onConfirm }: {
  title: string; detail?: ReactNode; note?: ReactNode; cancelLabel: string; confirmLabel: string; onCancel: () => void; onConfirm: () => void;
  /** For what can't be undone: a box to tick ("I understand") before the confirm button works. */
  ack?: ReactNode;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [acked, setAcked] = useState(false);
  useEffect(() => { cancel.current?.focus(); }, []);
  return (
    <div className="ac-dim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="ac-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ac-dialog-title" onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
        <h3 id="ac-dialog-title">{title}</h3>
        {detail && <p className="ac-dialog__detail">{detail}</p>}
        {note && <small className="ac-dialog__note">{note}</small>}
        {ack && <label className="ac-dialog__ack"><input type="checkbox" checked={acked} onChange={(e) => setAcked(e.target.checked)} /><span>{ack}</span></label>}
        <div className="ac-dialog__actions">
          <button ref={cancel} type="button" className="ac-btn" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className="ac-btn ac-btn--danger" disabled={!!ack && !acked} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
