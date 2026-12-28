"use client";
import { useEffect, useState } from "react";
import { CATEGORIES, type Category, type Key, categoryOf } from "@/lib/i18n";
import { dow } from "@/lib/dates";
import { periodOf, periodStart, type StartOverrides } from "@/lib/period";
import Icon from "./Icon";
import { useI18n } from "./I18n";
import { dayLabel } from "@/lib/dayLabel";
import { invalidate, useApi } from "./useApi";
import DatePicker from "./DatePicker";
import { askConfirm } from "./Confirm";
import { Button, Checkbox, DayHeader, Field, IconButton, List, ListRow, Select, Tabs } from "@achievee/ui";
import { Kpi, LoadFail, Panel, SkelRows } from "./Dash";
import { useWide } from "./useWide";
import CategoryGlyph from "./CategoryGlyph";
import SpendTable from "./SpendTable";
import BudgetCard, { useBudget } from "./BudgetCard";
import { todayStr } from "@/lib/clientTime";
import { goalsUrl, type GoalsData } from "./SavingGoals";

/** Days of spending listed before "show more": a week of them keeps the page short on a phone. */
const DAYS_SHOWN = 7;
type Row = { id: number; date: string; category: string; memo: string; amount: number; need: number };
type Inc = { id: number; date: string; memo: string; amount: number };
type Sav = { id: number; date: string; kind: "saving" | "invest"; memo: string; amount: number; goals: number[] };
type Filter = "all" | "waste" | Category;
const BARS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "var(--fg-3)"]; // one per CATEGORIES entry
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const send = (url: string, method: string, body?: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const digits = (s: string) => Number(s.replace(/[^\d]/g, ""));

/** Spending + income for one "month" that starts on `startDay` (e.g. the 25th when the salary arrives on the 25th). */
export default function ExpenseView({ sel, setSel, startDay, overrides, onOverride }: {
  sel: string; setSel: (d: string) => void; startDay: number; overrides: StartOverrides;
  onOverride: (month: string, day: number | null) => void;
}) {
  const { t, fmt } = useI18n();
  const { from, to } = periodOf(sel, startDay, overrides);
  const { data, error: expErr, reload } = useApi<Row[]>(`/api/expenses?from=${from}&to=${to}`);
  const { data: incData, error: incErr, reload: reloadInc } = useApi<Inc[]>(`/api/income?from=${from}&to=${to}`);
  const { data: savData, error: savErr, reload: reloadSav } = useApi<Sav[]>(`/api/savings?from=${from}&to=${to}`);
  const rows = data ?? [], incRows = incData ?? [], savRows = savData ?? [];
  // spending goals (fixed costs left out); an expense that pushes one to 80% or past it says so right away
  const budget = useBudget(sel, { from, to }, rows);
  const [alert, setAlert] = useState<ReturnType<typeof budget.check>>(null);
  useEffect(() => { if (!alert) return; const id = window.setTimeout(() => setAlert(null), 9000); return () => window.clearTimeout(id); }, [alert]);

  // --- expenses
  const [category, setCategory] = useState<Category>(CATEGORIES[0]);
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [need, setNeed] = useState(true);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState(""); // wide screens: the table's memo search
  const [editId, setEditId] = useState<number | null>(null);
  const [openRow, setOpenRow] = useState<number | null>(null); // the row whose actions are showing (tap on touch screens)
  const [draft, setDraft] = useState({ date: "", category: CATEGORIES[0] as Category, need: true, amount: "", memo: "" });
  const catName = (c: string) => t(`cat.${categoryOf(c)}` as Key);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(amount);
    if (!Number.isInteger(n) || n <= 0) return;
    const hit = budget.check({ date: sel, category, amount: n });
    const r = await send("/api/expenses", "POST", { date: sel, category, memo, amount: n, need });
    if (r.ok) setAlert(hit);
    setMemo(""); setAmount(""); setOpen(false); reload(); budget.reload();
  };
  const toggle = async (r: Row) => { await send("/api/expenses", "PATCH", { id: r.id, need: !r.need }); reload(); };
  // every delete asks first: one stray tap used to lose a record for good
  const sure = (date: string, label: string, amount: number) => askConfirm({ title: t("confirm.delete"), detail: `${fmt.monthDay(date)} · ${label} · ${fmt.money(amount)}` });
  const del = async (r: Row) => { if (!(await sure(r.date, r.memo || catName(r.category), r.amount))) return; await send(`/api/expenses?id=${r.id}`, "DELETE"); setOpenRow(null); reload(); };
  const startEdit = (r: Row) => {
    setEditId(r.id);
    setDraft({ date: r.date, category: categoryOf(r.category), need: !!r.need, amount: String(r.amount), memo: r.memo });
  };
  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(draft.amount);
    if (editId === null || !draft.date || !Number.isInteger(n) || n <= 0) return;
    await send("/api/expenses", "PATCH", { id: editId, date: draft.date, category: draft.category, memo: draft.memo, amount: n, need: draft.need });
    setEditId(null); reload();
  };

  // --- income
  const [iOpen, setIOpen] = useState(false);
  const [iAmount, setIAmount] = useState("");
  const [iMemo, setIMemo] = useState("");
  const [iEditId, setIEditId] = useState<number | null>(null);
  const [iDraft, setIDraft] = useState({ date: "", amount: "", memo: "" });
  const addInc = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(iAmount);
    if (!Number.isInteger(n) || n <= 0) return;
    await send("/api/income", "POST", { date: sel, memo: iMemo, amount: n });
    setIAmount(""); setIMemo(""); setIOpen(false); reloadInc();
  };
  const saveInc = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(iDraft.amount);
    if (iEditId === null || !iDraft.date || !Number.isInteger(n) || n <= 0) return;
    await send("/api/income", "PATCH", { id: iEditId, date: iDraft.date, memo: iDraft.memo, amount: n });
    setIEditId(null); reloadInc();
  };
  const delInc = async (r: Inc) => { if (!(await sure(r.date, r.memo || t("inc.income"), r.amount))) return; await send(`/api/income?id=${r.id}`, "DELETE"); reloadInc(); };

  // --- savings & investing (money set aside, not spending)
  const [sOpen, setSOpen] = useState(false);
  const [sKind, setSKind] = useState<Sav["kind"]>("saving");
  const [sAmount, setSAmount] = useState("");
  const [sMemo, setSMemo] = useState("");
  const [sEditId, setSEditId] = useState<number | null>(null);
  const [sDraft, setSDraft] = useState({ date: "", kind: "saving" as Sav["kind"], amount: "", memo: "", goals: [] as number[] });
  const kindName = (k: Sav["kind"]) => t(k === "invest" ? "sav.invest" : "sav.saving");
  // savings can count toward a saving goal; new ones go to the goal a finished one was carried on to, unless another is picked
  const { data: goalData } = useApi<GoalsData>(goalsUrl(sel, startDay));
  const goalList = (goalData?.goals ?? []).filter((g) => !g.done);
  const goalNames = (ids: number[]) => ids.map((id) => (goalData?.goals ?? []).find((g) => g.id === id)?.name).filter(Boolean).join(" + ");
  const [sGoals, setSGoals] = useState<number[] | null>(null);
  const pickedGoals = sGoals ?? (goalData?.defaultGoal ? [goalData.defaultGoal] : []);
  // one row can go toward several goals at once (a 100M goal and this year's 30M one grow together)
  const goalPick = (value: number[], onChange: (v: number[]) => void) => goalList.length > 0 && (
    <fieldset className="wide sav-goals">
      <legend>{t("sav.goal")}<small>{t("sav.goalsHint")}</small></legend>
      {goalList.map((g) => (
        <label key={g.id}>
          <Checkbox shape="square" checked={value.includes(g.id)} onChange={(e) => onChange(e.target.checked ? [...value, g.id] : value.filter((x) => x !== g.id))} />
          <span>{g.name}</span>
        </label>
      ))}
    </fieldset>
  );
  const addSav = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(sAmount);
    if (!Number.isInteger(n) || n <= 0) return;
    await send("/api/savings", "POST", { date: sel, kind: sKind, memo: sMemo, amount: n, goals: pickedGoals });
    setSAmount(""); setSMemo(""); setSOpen(false); setSGoals(null); reloadSav(); invalidate("/api/money");
  };
  const saveSav = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = digits(sDraft.amount);
    if (sEditId === null || !sDraft.date || !Number.isInteger(n) || n <= 0) return;
    await send("/api/savings", "PATCH", { id: sEditId, date: sDraft.date, kind: sDraft.kind, memo: sDraft.memo, amount: n, ...(goalList.length || sDraft.goals.length ? { goals: sDraft.goals } : {}) });
    setSEditId(null); reloadSav(); invalidate("/api/money");
  };
  const delSav = async (r: Sav) => { if (!(await sure(r.date, r.memo || kindName(r.kind), r.amount))) return; await send(`/api/savings?id=${r.id}`, "DELETE"); reloadSav(); invalidate("/api/money"); };

  // --- numbers
  const sum = (rs: { amount: number }[]) => rs.reduce((s, r) => s + r.amount, 0);
  const total = sum(rows), needSum = sum(rows.filter((r) => r.need)), wasteSum = total - needSum;
  const incomeTotal = sum(incRows), savedTotal = sum(savRows);
  const left = incomeTotal - total - savedTotal; // income minus spending minus what was set aside
  const shown = rows.filter((r) => filter === "all" || (filter === "waste" ? !r.need : categoryOf(r.category) === filter));
  // the category bars keep every category when one is picked (the picked one stands out); "not needed only" narrows them to that spending
  const catBase = filter === "waste" ? shown : rows, catTotal = sum(catBase);
  const byCat = CATEGORIES.map((c) => ({ c, v: sum(catBase.filter((r) => categoryOf(r.category) === c)) })).filter((x) => x.v).sort((a, b) => b.v - a.v);
  const isCat = filter !== "all" && filter !== "waste";
  // a bar filters the spending list to its category; the picked bar again clears it. On a phone the list is the other tab, so go there.
  const pickCat = (c: Category) => {
    const next = filter === c ? "all" : c;
    setFilter(next);
    if (narrow && next !== "all") { setView("list"); requestAnimationFrame(() => document.getElementById("ex-history")?.scrollIntoView({ block: "start", behavior: "smooth" })); }
  };
  const usedCats = CATEGORIES.map((c) => ({ c, v: sum(rows.filter((r) => categoryOf(r.category) === c)) })).filter((x) => x.v).sort((a, b) => b.v - a.v).map((x) => x.c);
  const chips: [Filter, string][] = [["all", t("exp.all")], ...(wasteSum > 0 ? [["waste", t("exp.wasteOnly")] as [Filter, string]] : []), ...usedCats.map((c) => [c, catName(c)] as [Filter, string])];
  // the list by day, newest first, each day with its total; a week of days first, the rest on request
  const [allDays, setAllDays] = useState(false);
  useEffect(() => { setAllDays(false); }, [from, filter]);
  const days: { date: string; rows: Row[] }[] = [];
  for (const r of [...shown].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)) {
    const last = days[days.length - 1];
    if (last?.date === r.date) last.rows.push(r); else days.push({ date: r.date, rows: [r] });
  }

  // phones: records and the look at them are two views (one long page was too much); wide screens show both side by side
  const narrow = !useWide(861);
  const [view, setView] = useState<"list" | "analysis">("list");
  const off = (part: "list" | "analysis") => narrow && view !== part;
  const today = todayStr();
  const lastInc = [...incRows].sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysLeft = today >= from && today < to ? Math.round((Date.parse(to) - Date.parse(today)) / 864e5) : 0;
  const addBtn = (isOpen: boolean, toggleOpen: () => void, label: string, text = t("common.add"), pri = false) => (
    <button type="button" className={`st-btn mx-add${pri ? " pri" : ""}${isOpen ? " open" : ""}`} aria-expanded={isOpen} aria-label={isOpen ? t("common.close") : label} onClick={toggleOpen}>
      <Icon name={isOpen ? "close" : "plus"} size={14} /><span>{isOpen ? t("common.close") : text}</span>
    </button>
  );
  const rowActs = (edit: () => void, remove: () => void) => (
    <span className="acts">
      <IconButton label={t("common.edit")} icon={<Icon name="edit" size={16} />} type="button" onClick={edit} />
      <IconButton label={t("common.delete")} icon={<Icon name="close" size={16} />} type="button" onClick={remove} />
    </span>
  );
  // before the first answer nothing is 0 or "none" yet: grey bars while loading, a dash and a retry when it failed
  const wait = (d: unknown, err: boolean) => d === null && !err;
  const fail = (d: unknown, err: boolean) => d === null && err;
  const anyWait = wait(data, expErr) || wait(incData, incErr) || wait(savData, savErr);
  const anyFail = fail(data, expErr) || fail(incData, incErr) || fail(savData, savErr);
  const listState = (d: unknown, err: boolean, retry: () => void, n: number, what?: string) =>
    fail(d, err) ? <LoadFail what={what} onRetry={retry} /> : wait(d, err) ? <SkelRows n={n} /> : null;
  const editTableForm = (
<form className="panel entry" onSubmit={saveEdit}>
                      <DatePicker value={draft.date} onChange={(dd) => setDraft({ ...draft, date: dd })} />
                      <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })} aria-label={t("exp.category")}>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{catName(c)}</option>)}
                      </Select>
                      <Select value={draft.need ? "need" : "waste"} onChange={(e) => setDraft({ ...draft, need: e.target.value === "need" })} aria-label={t("exp.needOrNot")}>
                        <option value="need">{t("exp.needOpt")}</option>
                        <option value="waste">{t("exp.wasteOpt")}</option>
                      </Select>
                      <Field placeholder={t("exp.amount")} inputMode="numeric" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} autoFocus />
                      <Field className="wide" placeholder={t("exp.memo")} value={draft.memo} onChange={(e) => setDraft({ ...draft, memo: e.target.value })} />
                      <div className="edit-actions">
                        <Button onClick={() => setEditId(null)}>{t("common.cancel")}</Button>
                        <Button type="submit" variant="primary">{t("common.save")}</Button>
                      </div>
                    </form>
  );
  const historyPanel = (
    <Panel id="ex-history" className="mx-hist" hidden={off("list")}
      title={<>{t("mx.spending")}{rows.length > 0 && <em className="num">{rows.length}</em>}</>}
      meta={<div className="mx-acts">
        {!narrow && rows.length > 0 && (
          <label className="mx-search"><Icon name="search" size={14} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("mx.search")} aria-label={t("mx.search")} /></label>
        )}
        {rows.length > 0 && (
          <Select className="mx-sel" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label={t("exp.filter")}>
            {chips.map(([k, label]) => <option key={k} value={k}>{k === "all" ? t("mx.allCats") : label}</option>)}
          </Select>
        )}
        {addBtn(open, () => setOpen(!open), t("exp.addAria"), t("exp.addAria"), true)}
      </div>}
      bottom={narrow && !allDays && days.length > DAYS_SHOWN ? <>
        <span>{t("mx.until", { d: fmt.monthDay(days[DAYS_SHOWN - 1].date) })}</span>
        <button type="button" className="mx-link" onClick={() => setAllDays(true)}>{t("exp.moreDays", { n: days.length - DAYS_SHOWN })}</button>
      </> : undefined}>
      {open && (
        <form className="panel entry mx-form" onSubmit={add}>
          <DatePicker value={sel} onChange={setSel} />
          <Select value={category} onChange={(e) => setCategory(e.target.value as Category)} aria-label={t("exp.category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{catName(c)}</option>)}</Select>
          <Select value={need ? "need" : "waste"} onChange={(e) => setNeed(e.target.value === "need")} aria-label={t("exp.needOrNot")}>
            <option value="need">{t("exp.needOpt")}</option>
            <option value="waste">{t("exp.wasteOpt")}</option>
          </Select>
          <Field placeholder={t("exp.amount")} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          <Field className="wide" placeholder={t("exp.memo")} value={memo} onChange={(e) => setMemo(e.target.value)} />
          <Button type="submit" variant="primary">{t("common.add")}</Button>
        </form>
      )}
      {listState(data, expErr, reload, 4, t("mx.loadFail")) ?? (rows.length === 0 && !open && narrow && <p className="mx-empty">{t("mx.noSpend")}</p>)}
      {narrow ? (
      <div className="ex-days">
        {(allDays ? days : days.slice(0, DAYS_SHOWN)).map((d) => (
          <div key={d.date}>
            <DayHeader day={dayLabel(d.date, today, fmt, { today: t("common.today"), yesterday: t("common.yesterday") })} total={`−${fmt.money(sum(d.rows))}`} />
            <List className="ex-card">
              {d.rows.map((r) => editId === r.id ? (
                <form className="panel entry" key={r.id} onSubmit={saveEdit}>
                  <DatePicker value={draft.date} onChange={(dd) => setDraft({ ...draft, date: dd })} />
                  <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })} aria-label={t("exp.category")}>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{catName(c)}</option>)}
                  </Select>
                  <Select value={draft.need ? "need" : "waste"} onChange={(e) => setDraft({ ...draft, need: e.target.value === "need" })} aria-label={t("exp.needOrNot")}>
                    <option value="need">{t("exp.needOpt")}</option>
                    <option value="waste">{t("exp.wasteOpt")}</option>
                  </Select>
                  <Field placeholder={t("exp.amount")} inputMode="numeric" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} autoFocus />
                  <Field className="wide" placeholder={t("exp.memo")} value={draft.memo} onChange={(e) => setDraft({ ...draft, memo: e.target.value })} />
                  <div className="edit-actions">
                    <Button onClick={() => setEditId(null)}>{t("common.cancel")}</Button>
                    <Button type="submit" variant="primary">{t("common.save")}</Button>
                  </div>
                </form>
              ) : (() => {
                const c = categoryOf(r.category);
                return (
                  <ListRow key={r.id} icon={<CategoryGlyph c={c} />} title={r.memo || catName(c)} meta={r.memo ? catName(c) : undefined}
                    flag={r.need ? undefined : t("exp.waste")} amount={fmt.money(r.amount)}
                    open={openRow === r.id} onClick={() => setOpenRow(openRow === r.id ? null : r.id)}
                    actions={<>
                      <Button variant="ghost" size="sm" onClick={() => toggle(r)}>{r.need ? t("exp.toWaste") : t("exp.toNeed")}</Button>
                      <IconButton label={t("common.edit")} icon={<Icon name="edit" size={16} />} type="button" onClick={() => startEdit(r)} />
                      <IconButton label={t("common.delete")} icon={<Icon name="close" size={16} />} type="button" onClick={() => del(r)} />
                    </>} />
                );
              })())}
            </List>
          </div>
        ))}
      </div>
      ) : data && <SpendTable rows={shown} query={query} catName={catName} bars={(c) => BARS[CATEGORIES.indexOf(c as Category)] ?? BARS[BARS.length - 1]} editId={editId} editForm={editTableForm}
        onToggle={toggle} onEdit={startEdit} onDelete={del} />}
    </Panel>
  );
  const budgetPanel = <div hidden={off("analysis")} className="mx-budget"><BudgetCard b={budget} today={today} nextPeriod={periodOf(today, startDay, overrides).to} loading={wait(data, expErr)} /></div>;
  const catsPanel = (
      <Panel className="mx-cats" hidden={off("analysis")}
        title={t("mx.byCat")} meta={<small className="num mx-total">{fmt.money(catTotal)}</small>}
        bottom={<details className="period">
          <summary>{t("inc.periodEdit")}</summary>
          {[from, to].map((edge) => {
            const month = edge.slice(0, 7), day = Number(edge.slice(8)), custom = overrides[month] !== undefined;
            return (
              <div className="period-row" key={month}>
                <label htmlFor={`pay-${month}`}>{t("inc.startOf", { m: fmt.monthYear(month) })}</label>
                <Select id={`pay-${month}`} value={day} onChange={(e) => { const d = Number(e.target.value); onOverride(month, d === startDay ? null : d); }}>
                  {DAYS.map((d) => <option key={d} value={d}>{t("inc.day", { n: d })}</option>)}
                </Select>
                {custom && <Button variant="ghost" type="button" onClick={() => onOverride(month, null)}>{t("inc.payReset", { n: periodStart(month, startDay).slice(8) })}</Button>}
              </div>
            );
          })}
          <small>{t("inc.payHint")}</small>
        </details>}>
        {fail(data, expErr) ? <p className="mx-empty">{t("common.loadFailShort")}</p> : wait(data, expErr) ? <SkelRows n={3} kind="open" /> : byCat.length === 0 ? <p className="mx-empty">{t("mx.noSpend")}</p> : (
          <div className={`hbars mx-pick${isCat ? " picking" : ""}`}>
            {byCat.map(({ c, v }) => (
              <button type="button" className={`hbar${filter === c ? " on" : ""}`} key={c} aria-pressed={filter === c} title={filter === c ? t("mx.catClear") : t("mx.catShow", { c: catName(c) })} onClick={() => pickCat(c)}>
                <span>{catName(c)}</span><div><i style={{ width: `${(v / catTotal) * 100}%`, ["--bar" as string]: BARS[CATEGORIES.indexOf(c)] }} /></div><em className="num">{fmt.money(v)}</em>
              </button>
            ))}
          </div>
        )}
      </Panel>
  );
  const incAdd = addBtn(iOpen, () => setIOpen(!iOpen), t("inc.addAria"));
  const savAdd = addBtn(sOpen, () => setSOpen(!sOpen), t("sav.addAria"));
  const incomeBody = (
    <>
        {iOpen && (
          <form className="panel entry mx-form" onSubmit={addInc}>
            <DatePicker value={sel} onChange={setSel} />
            <Field placeholder={t("exp.amount")} inputMode="numeric" value={iAmount} onChange={(e) => setIAmount(e.target.value)} autoFocus />
            <Field className="wide" placeholder={t("exp.memo")} value={iMemo} onChange={(e) => setIMemo(e.target.value)} />
            <Button type="submit" variant="primary">{t("common.add")}</Button>
          </form>
        )}
        {listState(incData, incErr, reloadInc, 2) ?? (incRows.length === 0 && !iOpen && <p className="mx-empty">{t("inc.empty")}</p>)}
        {incRows.map((r) => iEditId === r.id ? (
          <form className="panel entry mx-form" key={r.id} onSubmit={saveInc}>
            <DatePicker value={iDraft.date} onChange={(d) => setIDraft({ ...iDraft, date: d })} />
            <Field placeholder={t("exp.amount")} inputMode="numeric" value={iDraft.amount} onChange={(e) => setIDraft({ ...iDraft, amount: e.target.value })} autoFocus />
            <Field className="wide" placeholder={t("exp.memo")} value={iDraft.memo} onChange={(e) => setIDraft({ ...iDraft, memo: e.target.value })} />
            <div className="edit-actions">
              <Button onClick={() => setIEditId(null)}>{t("common.cancel")}</Button>
              <Button type="submit" variant="primary">{t("common.save")}</Button>
            </div>
          </form>
        ) : (
          <div className="mx-row" key={r.id}>
            <div><b>{r.memo || t("inc.income")}</b><small>{fmt.monthDay(r.date)}</small></div>
            <b className="num inc">{fmt.money(r.amount)}</b>
            {rowActs(() => { setIEditId(r.id); setIDraft({ date: r.date, amount: String(r.amount), memo: r.memo }); }, () => delInc(r))}
          </div>
        ))}
    </>
  );
  const savingsBody = (
    <>
        {sOpen && (
          <form className="panel entry mx-form" onSubmit={addSav}>
            <DatePicker value={sel} onChange={setSel} />
            <Select value={sKind} onChange={(e) => setSKind(e.target.value as Sav["kind"])} aria-label={t("sav.kind")}>
              <option value="saving">{t("sav.saving")}</option>
              <option value="invest">{t("sav.invest")}</option>
            </Select>
            <Field placeholder={t("exp.amount")} inputMode="numeric" value={sAmount} onChange={(e) => setSAmount(e.target.value)} autoFocus />
            {goalPick(pickedGoals, (v) => setSGoals(v))}
            <Field className="wide" placeholder={t("exp.memo")} value={sMemo} onChange={(e) => setSMemo(e.target.value)} />
            <Button type="submit" variant="primary">{t("common.add")}</Button>
          </form>
        )}
        {listState(savData, savErr, reloadSav, 2) ?? (savRows.length === 0 && !sOpen && <p className="mx-empty">{t("sav.empty")}</p>)}
        {savRows.map((r) => sEditId === r.id ? (
          <form className="panel entry mx-form" key={r.id} onSubmit={saveSav}>
            <DatePicker value={sDraft.date} onChange={(d) => setSDraft({ ...sDraft, date: d })} />
            <Select value={sDraft.kind} onChange={(e) => setSDraft({ ...sDraft, kind: e.target.value as Sav["kind"] })} aria-label={t("sav.kind")}>
              <option value="saving">{t("sav.saving")}</option>
              <option value="invest">{t("sav.invest")}</option>
            </Select>
            <Field placeholder={t("exp.amount")} inputMode="numeric" value={sDraft.amount} onChange={(e) => setSDraft({ ...sDraft, amount: e.target.value })} autoFocus />
            {goalPick(sDraft.goals, (v) => setSDraft({ ...sDraft, goals: v }))}
            <Field className="wide" placeholder={t("exp.memo")} value={sDraft.memo} onChange={(e) => setSDraft({ ...sDraft, memo: e.target.value })} />
            <div className="edit-actions">
              <Button onClick={() => setSEditId(null)}>{t("common.cancel")}</Button>
              <Button type="submit" variant="primary">{t("common.save")}</Button>
            </div>
          </form>
        ) : (
          <div className="mx-row" key={r.id}>
            <div><b>{r.memo || kindName(r.kind)}</b><small>{[fmt.monthDay(r.date), kindName(r.kind), goalNames(r.goals)].filter(Boolean).join(", ")}</small></div>
            <b className="num sav">{fmt.money(r.amount)}</b>
            {rowActs(() => { setSEditId(r.id); setSDraft({ date: r.date, kind: r.kind, amount: String(r.amount), memo: r.memo, goals: r.goals ?? [] }); }, () => delSav(r))}
          </div>
        ))}
    </>
  );
  return (
    <div className="st mx">
      {narrow && <Tabs variant="segment" className="ex-views" value={view} onChange={setView} items={[{ value: "list", label: t("exp.history") }, { value: "analysis", label: t("exp.analysis") }]} />}
      <div className="st-kpis n4">
        <Kpi label={t("inc.income")} loading={wait(incData, incErr)} value={fail(incData, incErr) ? "–" : fmt.money(incomeTotal)} sub={fail(incData, incErr) ? undefined : lastInc ? [fmt.monthDay(lastInc.date), lastInc.memo].filter(Boolean).join(" ") : t("mx.none")} />
        {wait(data, expErr) ? <Kpi label={t("cal.spent")} value="" loading /> : fail(data, expErr) ? <Kpi label={t("cal.spent")} value="–" /> : <div className="st-kpi static">
          <small>{t("cal.spent")}</small><b className="st-v">{fmt.money(total)}</b>
          {total > 0 && <div className="split mx-need" aria-hidden="true"><i style={{ width: `${(needSum / total) * 100}%` }} /><i style={{ width: `${(wasteSum / total) * 100}%` }} /></div>}
          <span className="st-d">{total > 0 ? t("mx.wasteOf", { m: fmt.money(wasteSum), p: Math.round((wasteSum / total) * 100) }) : t("mx.none")}</span>
        </div>}
        <Kpi label={t("sav.title")} loading={wait(savData, savErr)} value={fail(savData, savErr) ? "–" : fmt.money(savedTotal)} sub={fail(savData, savErr) ? undefined : savedTotal > 0 && incomeTotal > 0 ? t("sav.rate", { p: Math.round((savedTotal / incomeTotal) * 100) }) : t("mx.none")} />
        <Kpi label={t("inc.balance")} loading={anyWait && !anyFail} value={anyFail ? "–" : fmt.money(left)} sub={anyFail ? undefined : daysLeft > 0 ? t("mx.daysLeft", { n: daysLeft }) : undefined} />
      </div>
      {alert && (
        <div className={`budget-alert ${alert.level}`} role="status">
          <span>{alert.level === "over"
            ? t(alert.scope === "week" ? "bud.alertOverW" : "bud.alertOverM", { m: fmt.money(-alert.line.left) })
            : t(alert.scope === "week" ? "bud.alertNearW" : "bud.alertNearM", { p: Math.round((alert.line.spent / alert.line.limit) * 100), m: fmt.money(alert.line.left) })}</span>
          <IconButton size="sm" label={t("common.close")} icon={<Icon name="close" size={14} />} onClick={() => setAlert(null)} />
        </div>
      )}
      {narrow ? (
        <div className="mx-split">
          {historyPanel}
          <div className="mx-side">
            {budgetPanel}
            {catsPanel}
            <Panel id="ex-income" className="mx-rows" hidden={off("list")} title={t("inc.income")} meta={incAdd}>{incomeBody}</Panel>
            <Panel id="ex-savings" className="mx-rows" hidden={off("list")}
              title={<>{t("sav.title")}{incomeTotal > 0 && savedTotal > 0 && <small>{t("sav.rate", { p: Math.round((savedTotal / incomeTotal) * 100) })}</small>}</>}
              meta={savAdd}>{savingsBody}</Panel>
          </div>
        </div>
      ) : (
        <>
          {/* wide screens: the month's summaries in one row, then the spending as a table across the page */}
          <h2 className="mx-sec">{t("mx.glance")}</h2>
          <div className="mx-sum3">
            {budgetPanel}
            {catsPanel}
            <Panel className="mx-io" title={t("mx.io")}>
              <section id="ex-income"><header><h4>{t("inc.income")}</h4>{incAdd}</header>{incomeBody}</section>
              <section id="ex-savings"><header><h4>{t("sav.title")}{incomeTotal > 0 && savedTotal > 0 && <small>{t("sav.rate", { p: Math.round((savedTotal / incomeTotal) * 100) })}</small>}</h4>{savAdd}</header>{savingsBody}</section>
            </Panel>
          </div>
          {historyPanel}
        </>
      )}
    </div>
  );
}
