"use client";
import { type ReactNode, useState } from "react";
import { categoryOf } from "@/lib/i18n";
import { useI18n } from "./I18n";
import Icon from "./Icon";

export type SpendRow = { id: number; date: string; category: string; memo: string; amount: number; need: number };
type Sort = "date" | "amount";

/** Rows shown before "show more": a month of a busy person's spending stays one screen of scrolling. */
const ROWS_SHOWN = 40;

/**
 * Wide screens: the period's spending as a table. Newest first, with the date only on a day's first row so days still read as groups;
 * sorted by amount, every row carries its date. Searching matches the memo or the category name. The last line counts what is shown.
 * Row actions (need/not needed, edit, delete) show on hover or focus.
 */
export default function SpendTable({ rows, query, catName, bars, editId, editForm, onToggle, onEdit, onDelete }: {
  rows: readonly SpendRow[]; query: string; catName: (c: string) => string; bars: (c: string) => string;
  editId: number | null; editForm: ReactNode;
  onToggle: (r: SpendRow) => void; onEdit: (r: SpendRow) => void; onDelete: (r: SpendRow) => void;
}) {
  const { t, fmt } = useI18n();
  const [sort, setSort] = useState<Sort>("date");
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const hits = q ? rows.filter((r) => r.memo.toLowerCase().includes(q) || catName(r.category).toLowerCase().includes(q)) : rows;
  const sorted = [...hits].sort(sort === "amount" ? (a, b) => b.amount - a.amount || b.date.localeCompare(a.date) : (a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const shown = all ? sorted : sorted.slice(0, ROWS_SHOWN);
  const total = hits.reduce((s, r) => s + r.amount, 0);
  const head = (key: Sort, label: string, cls = "") => (
    <th scope="col" className={cls} aria-sort={sort === key ? "descending" : "none"}>
      <button type="button" className={sort === key ? "on" : ""} onClick={() => setSort(key)}>{label}{sort === key && <span aria-hidden="true"> ↓</span>}</button>
    </th>
  );

  if (hits.length === 0) return <p className="mx-empty">{q ? t("mx.noMatch") : t("mx.noSpend")}</p>;
  return (
    <>
      <table className="mx-table">
        <thead>
          <tr>{head("date", t("mx.colDate"), "d")}<th scope="col">{t("mx.colWhat")}</th><th scope="col" className="c">{t("mx.colCat")}</th>{head("amount", t("mx.colAmount"), "a")}</tr>
        </thead>
        <tbody>
          {shown.map((r, i) => {
            const c = categoryOf(r.category);
            const first = sort === "amount" || i === 0 || shown[i - 1].date !== r.date;
            if (editId === r.id) return <tr key={r.id} className="edit"><td colSpan={4}>{editForm}</td></tr>;
            return (
              <tr key={r.id} className={first ? "first" : undefined}>
                <td className="d num">{first ? fmt.shortDay(r.date) : <span className="sr-only">{fmt.shortDay(r.date)}</span>}</td>
                <td className="m"><div><span>{r.memo || catName(c)}</span>{!r.need && <em className="ac-badge">{t("exp.waste")}</em>}</div></td>
                <td className="c"><i style={{ background: bars(c) }} aria-hidden="true" />{catName(c)}</td>
                <td className="a num">
                  <b>{fmt.money(r.amount)}</b>
                  <span className="mx-tacts">
                    <button type="button" className="st-btn" onClick={() => onToggle(r)}>{r.need ? t("exp.toWaste") : t("exp.toNeed")}</button>
                    <button type="button" className="st-btn ic" aria-label={t("common.edit")} onClick={() => onEdit(r)}><Icon name="edit" size={15} /></button>
                    <button type="button" className="st-btn ic" aria-label={t("common.delete")} onClick={() => onDelete(r)}><Icon name="close" size={15} /></button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mx-tfoot">
        <span>{t("mx.countSum", { n: hits.length, m: fmt.money(total) })}</span>
        {!all && sorted.length > ROWS_SHOWN && <button type="button" className="mx-link" onClick={() => setAll(true)}>{t("mx.moreRows", { n: sorted.length - ROWS_SHOWN })}</button>}
      </div>
    </>
  );
}
