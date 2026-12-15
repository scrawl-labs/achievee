import { neon } from "@neondatabase/serverless";
import { cleanOverrides, type StartOverrides } from "./period";
import { NO_BUDGET, type Budget } from "./budget";
import { decrypt, encrypt, EncryptionConfigError } from "./crypto";
import { parseHiddenCalendars } from "./calendarSources";

// Diary + expenses live in Postgres (Neon via Vercel Marketplace; sets DATABASE_URL). Rows are keyed by the Google account id.
let _sql: ReturnType<typeof neon> | undefined;
let _ready: Promise<unknown> | undefined;

/** Lazily connected so `next build` never needs the database; the schema is created on first use. */
async function sql() {
  _sql ??= neon(process.env.DATABASE_URL ?? "", { fetchOptions: { cache: "no-store" } }); // never let the framework's data cache answer a query
  const s = _sql;
  _ready ??= s.transaction([
    s`CREATE TABLE IF NOT EXISTS diary (
      "user" TEXT NOT NULL, date TEXT NOT NULL, mood TEXT, body TEXT NOT NULL DEFAULT '',
      PRIMARY KEY ("user", date))`,
    s`ALTER TABLE diary ADD COLUMN IF NOT EXISTS emotions TEXT NOT NULL DEFAULT ''`,
    s`CREATE TABLE IF NOT EXISTS expense (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, category TEXT NOT NULL,
      memo TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL, need INTEGER NOT NULL DEFAULT 1)`,
    s`CREATE INDEX IF NOT EXISTS expense_user_date ON expense ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS income (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL)`,
    s`CREATE INDEX IF NOT EXISTS income_user_date ON income ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS saving (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL)`,
    s`CREATE INDEX IF NOT EXISTS saving_user_date ON saving ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS settings ("user" TEXT PRIMARY KEY, month_start_day INTEGER NOT NULL DEFAULT 1)`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS workout_goal INTEGER NOT NULL DEFAULT 3`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT ''`,
    s`CREATE TABLE IF NOT EXISTS push_sub (endpoint TEXT PRIMARY KEY, "user" TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, tz TEXT NOT NULL DEFAULT 'UTC', locale TEXT NOT NULL DEFAULT 'en', last_sent TEXT NOT NULL DEFAULT '')`,
    s`CREATE INDEX IF NOT EXISTS push_sub_user ON push_sub ("user")`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS start_overrides TEXT NOT NULL DEFAULT ''`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS water_goal INTEGER NOT NULL DEFAULT 2000`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS protein_goal INTEGER NOT NULL DEFAULT 100`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS hidden_calendars TEXT NOT NULL DEFAULT ''`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS budget_month INTEGER NOT NULL DEFAULT 0`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS budget_week INTEGER NOT NULL DEFAULT 0`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS budget_from TEXT NOT NULL DEFAULT ''`,
    s`CREATE TABLE IF NOT EXISTS intake ("user" TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, PRIMARY KEY ("user", date, kind))`,
    s`CREATE TABLE IF NOT EXISTS workout (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, minutes INTEGER NOT NULL, memo TEXT NOT NULL DEFAULT '')`,
    s`CREATE INDEX IF NOT EXISTS workout_user_date ON workout ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS body (id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL)`,
    s`CREATE INDEX IF NOT EXISTS body_user_date ON body ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS integration (
      "user" TEXT NOT NULL, provider TEXT NOT NULL, config TEXT NOT NULL, PRIMARY KEY ("user", provider))`,
    s`CREATE TABLE IF NOT EXISTS weekly_review (
      "user" TEXT NOT NULL, week_start TEXT NOT NULL, good TEXT NOT NULL DEFAULT '', hard TEXT NOT NULL DEFAULT '',
      plan TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', PRIMARY KEY ("user", week_start))`,
    s`CREATE TABLE IF NOT EXISTS goal (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, scope TEXT NOT NULL CHECK (scope IN ('day', 'week')),
      period_start TEXT NOT NULL, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE,
      position INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS goal_user_scope_period ON goal ("user", scope, period_start)`,
    s`CREATE TABLE IF NOT EXISTS todo (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE,
      position INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS todo_user_date ON todo ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS native_event (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL,
      title TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS native_event_user_date ON native_event ("user", date)`,
    // an appointment (shown in Upcoming) or a plan block (a time slot you set yourself); rows from before are appointments
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'appointment'`,
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS end_date TEXT NOT NULL DEFAULT ''`, // '' (rows from before): the same day as date
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS all_day BOOLEAN NOT NULL DEFAULT false`,
    s`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    // Mallow's monthly letter, written once per month (pages are kept encrypted)
    s`CREATE TABLE IF NOT EXISTS monthly_letter (
      "user" TEXT NOT NULL, ym TEXT NOT NULL, locale TEXT NOT NULL, pages TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY ("user", ym))`,
    s`CREATE TABLE IF NOT EXISTS accounts (
      provider TEXT NOT NULL, provider_account_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (provider, provider_account_id))`,
  ]).catch((e) => { _ready = undefined; throw e; });
  await _ready;
  return s;
}

const bounds = (ym: string) => [`${ym}-01`, `${ym}-31`] as const;

export type DiaryRow = { date: string; mood: string | null; body: string; emotions: string[] };
type DiaryDb = { date: string; mood: string | null; body: string; emotions: string };
/** emotion word ids, stored as one encrypted comma-separated string */
const splitIds = (v: string) => decrypt(v ?? "").split(",").filter(Boolean);
export type ExpenseRow = { id: number; date: string; category: string; memo: string; amount: number; need: number };

export const diary = {
  /** Date and mood of the entries that have a mood, in [from, to]. The mood is a plain 1..5; the text and emotion words are never read here. */
  async moods(user: string, from: string, to: string): Promise<{ date: string; mood: number }[]> {
    const s = await sql();
    const rows = (await s`SELECT date, mood FROM diary WHERE "user"=${user} AND date >= ${from} AND date <= ${to} AND mood IS NOT NULL`) as { date: string; mood: string }[];
    return rows.map((r) => ({ date: r.date, mood: Number(r.mood) })).filter((r) => r.mood >= 1 && r.mood <= 5);
  },
  /** Whether the day already has at least one emotion word (the words are decrypted here and only counted). */
  async hasEmotions(user: string, date: string): Promise<boolean> {
    const s = await sql();
    const rows = (await s`SELECT emotions FROM diary WHERE "user"=${user} AND date=${date}`) as { emotions: string }[];
    return rows.length > 0 && splitIds(rows[0].emotions).length > 0;
  },
  /** One day's entry, or null. */
  async day(user: string, date: string): Promise<DiaryRow | null> {
    const s = await sql();
    const rows = (await s`SELECT date, mood, body, emotions FROM diary WHERE "user"=${user} AND date=${date}`) as DiaryDb[];
    return rows.length ? { ...rows[0], body: decrypt(rows[0].body), emotions: splitIds(rows[0].emotions) } : null;
  },
  async month(user: string, ym: string): Promise<DiaryRow[]> {
    const s = await sql(), [a, b] = bounds(ym);
    const rows = (await s`SELECT date, mood, body, emotions FROM diary WHERE "user"=${user} AND date BETWEEN ${a} AND ${b} ORDER BY date`) as DiaryDb[];
    return rows.map((r) => ({ ...r, body: decrypt(r.body), emotions: splitIds(r.emotions) }));
  },
  async upsert(user: string, date: string, mood: string | null, body: string, emotions: string[] = []) {
    const s = await sql();
    await s`INSERT INTO diary ("user", date, mood, body, emotions) VALUES (${user}, ${date}, ${mood}, ${encrypt(body)}, ${encrypt(emotions.join(","))})
      ON CONFLICT ("user", date) DO UPDATE SET mood = EXCLUDED.mood, body = EXCLUDED.body, emotions = EXCLUDED.emotions`;
  },
  /** every day that has emotion words, oldest first (for vocabulary stats) */
  async emotionDays(user: string): Promise<{ date: string; mood: string | null; ids: string[] }[]> {
    const s = await sql();
    const rows = (await s`SELECT date, mood, emotions FROM diary WHERE "user"=${user} AND emotions <> '' ORDER BY date`) as { date: string; mood: string | null; emotions: string }[];
    return rows.map((r) => ({ date: r.date, mood: r.mood, ids: splitIds(r.emotions) })).filter((r) => r.ids.length);
  },
  async remove(user: string, date: string) {
    const s = await sql();
    await s`DELETE FROM diary WHERE "user"=${user} AND date=${date}`;
  },
};

/** Remove everything stored for a user (the in-app "Delete my data"). */
export async function deleteUserData(user: string) {
  const s = await sql();
  await s.transaction([
    s`DELETE FROM diary WHERE "user"=${user}`, s`DELETE FROM expense WHERE "user"=${user}`,
    s`DELETE FROM income WHERE "user"=${user}`, s`DELETE FROM saving WHERE "user"=${user}`, s`DELETE FROM workout WHERE "user"=${user}`, s`DELETE FROM body WHERE "user"=${user}`, s`DELETE FROM intake WHERE "user"=${user}`, s`DELETE FROM settings WHERE "user"=${user}`, s`DELETE FROM weekly_review WHERE "user"=${user}`, s`DELETE FROM goal WHERE "user"=${user}`, s`DELETE FROM todo WHERE "user"=${user}`, s`DELETE FROM native_event WHERE "user"=${user}`, s`DELETE FROM integration WHERE "user"=${user}`, s`DELETE FROM push_sub WHERE "user"=${user}`, s`DELETE FROM monthly_letter WHERE "user"=${user}`,
    s`DELETE FROM accounts WHERE user_id=${user}`, s`DELETE FROM users WHERE id=${user}`,
  ]);
}

export type IncomeRow = { id: number; date: string; memo: string; amount: number };

export const expenses = {
  /** [from, to) without the memo: nothing to decrypt, for totals and trends. */
  async slim(user: string, from: string, to: string): Promise<{ date: string; category: string; amount: number; need: number }[]> {
    const s = await sql();
    return (await s`SELECT date, category, amount, need FROM expense WHERE "user"=${user} AND date >= ${from} AND date < ${to}`) as { date: string; category: string; amount: number; need: number }[];
  },
  /** [from, to) — `to` exclusive, for custom month starts. */
  async range(user: string, from: string, to: string): Promise<ExpenseRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, category, memo, amount, need FROM expense
      WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date DESC, id DESC`) as ExpenseRow[];
    return rows.map((r) => ({ ...r, memo: decrypt(r.memo) }));
  },
  async month(user: string, ym: string): Promise<ExpenseRow[]> {
    const s = await sql(), [a, b] = bounds(ym);
    const rows = (await s`SELECT id, date, category, memo, amount, need FROM expense
      WHERE "user"=${user} AND date BETWEEN ${a} AND ${b} ORDER BY date DESC, id DESC`) as ExpenseRow[];
    return rows.map((r) => ({ ...r, memo: decrypt(r.memo) }));
  },
  async add(user: string, date: string, category: string, memo: string, amount: number, need: boolean): Promise<number> {
    const s = await sql();
    const [r] = (await s`INSERT INTO expense ("user", date, category, memo, amount, need) VALUES (${user}, ${date}, ${category}, ${encrypt(memo)}, ${amount}, ${need ? 1 : 0}) RETURNING id`) as { id: number }[];
    return r.id;
  },
  async update(user: string, id: number, f: { date: string; category: string; memo: string; amount: number; need: boolean }) {
    const s = await sql();
    await s`UPDATE expense SET date=${f.date}, category=${f.category}, memo=${encrypt(f.memo)}, amount=${f.amount}, need=${f.need ? 1 : 0}
      WHERE "user"=${user} AND id=${id}`;
  },
  async setNeed(user: string, id: number, need: boolean) {
    const s = await sql();
    await s`UPDATE expense SET need=${need ? 1 : 0} WHERE "user"=${user} AND id=${id}`;
  },
  async remove(user: string, id: number) {
    const s = await sql();
    await s`DELETE FROM expense WHERE "user"=${user} AND id=${id}`;
  },
};

export const income = {
  /** [from, to) without the memo, for totals and trends. */
  async slim(user: string, from: string, to: string): Promise<{ date: string; amount: number }[]> {
    const s = await sql();
    return (await s`SELECT date, amount FROM income WHERE "user"=${user} AND date >= ${from} AND date < ${to}`) as { date: string; amount: number }[];
  },
  async range(user: string, from: string, to: string): Promise<IncomeRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, memo, amount FROM income
      WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date DESC, id DESC`) as IncomeRow[];
    return rows.map((r) => ({ ...r, memo: decrypt(r.memo) }));
  },
  async add(user: string, date: string, memo: string, amount: number): Promise<number> {
    const s = await sql();
    const [r] = (await s`INSERT INTO income ("user", date, memo, amount) VALUES (${user}, ${date}, ${encrypt(memo)}, ${amount}) RETURNING id`) as { id: number }[];
    return r.id;
  },
  async update(user: string, id: number, f: { date: string; memo: string; amount: number }) {
    const s = await sql();
    await s`UPDATE income SET date=${f.date}, memo=${encrypt(f.memo)}, amount=${f.amount} WHERE "user"=${user} AND id=${id}`;
  },
  async remove(user: string, id: number) {
    const s = await sql();
    await s`DELETE FROM income WHERE "user"=${user} AND id=${id}`;
  },
};

import type { WorkoutRow } from "./workout";
import type { BodyRow, BodyValues } from "./body";
import type { IntakeRow, IntakeKind } from "./intake";
import { TODO_HARD_LIMIT, type TodoCountRow, type TodoCreate, type TodoPatch, type TodoRow } from "./todos";
import { NATIVE_EVENT_HARD_LIMIT, type EventKind, type NativeEventCreate, type NativeEventPatch, type NativeEventRow } from "./nativeEvents";
import { GOAL_HARD_LIMIT, type GoalCreate, type GoalPatch, type GoalRow, type GoalScope } from "./goals";
export type SavingRow = { id: number; date: string; kind: "saving" | "invest"; memo: string; amount: number };

/** Money set aside: kept apart from expenses so investing a fixed amount is not counted as spending. */
export const savings = {
  /** [from, to) without the memo, for totals and trends. */
  async slim(user: string, from: string, to: string): Promise<{ date: string; amount: number }[]> {
    const s = await sql();
    return (await s`SELECT date, amount FROM saving WHERE "user"=${user} AND date >= ${from} AND date < ${to}`) as { date: string; amount: number }[];
  },
  async range(user: string, from: string, to: string): Promise<SavingRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, kind, memo, amount FROM saving
      WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date DESC, id DESC`) as SavingRow[];
    return rows.map((r) => ({ ...r, memo: decrypt(r.memo) }));
  },
  async add(user: string, date: string, kind: string, memo: string, amount: number) {
    const s = await sql();
    await s`INSERT INTO saving ("user", date, kind, memo, amount) VALUES (${user}, ${date}, ${kind}, ${encrypt(memo)}, ${amount})`;
  },
  async update(user: string, id: number, f: { date: string; kind: string; memo: string; amount: number }) {
    const s = await sql();
    await s`UPDATE saving SET date=${f.date}, kind=${f.kind}, memo=${encrypt(f.memo)}, amount=${f.amount} WHERE "user"=${user} AND id=${id}`;
  },
  async remove(user: string, id: number) {
    const s = await sql();
    await s`DELETE FROM saving WHERE "user"=${user} AND id=${id}`;
  },
};

/** Daily water (ml) and protein (g) totals: one row per day and kind. */
export const intake = {
  async range(user: string, from: string, to: string): Promise<IntakeRow[]> {
    const s = await sql();
    return (await s`SELECT date, kind, amount FROM intake WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date`) as IntakeRow[];
  },
  async add(user: string, date: string, kind: string, delta: number) {
    const s = await sql();
    await s`INSERT INTO intake ("user", date, kind, amount) VALUES (${user}, ${date}, ${kind}, GREATEST(${delta}, 0))
      ON CONFLICT ("user", date, kind) DO UPDATE SET amount = GREATEST(0, intake.amount + ${delta})`;
  },
  async set(user: string, date: string, kind: string, amount: number) {
    const s = await sql();
    await s`INSERT INTO intake ("user", date, kind, amount) VALUES (${user}, ${date}, ${kind}, ${amount})
      ON CONFLICT ("user", date, kind) DO UPDATE SET amount = EXCLUDED.amount`;
  },
};

/** Body measurements (InBody and similar). All the numbers live in one encrypted JSON string; only the date is readable by the database. */
export const body = {
  async list(user: string, limit: number): Promise<BodyRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, data FROM body WHERE "user"=${user} ORDER BY date DESC, id DESC LIMIT ${limit}`) as { id: number; date: string; data: string }[];
    return rows.flatMap((r) => { try { return [{ id: r.id, date: r.date, ...JSON.parse(decrypt(r.data)) as BodyValues }]; } catch { return []; } });
  },
  async add(user: string, date: string, v: BodyValues) {
    const s = await sql();
    await s`INSERT INTO body ("user", date, data) VALUES (${user}, ${date}, ${encrypt(JSON.stringify(v))})`;
  },
  async update(user: string, id: number, date: string, v: BodyValues) {
    const s = await sql();
    await s`UPDATE body SET date=${date}, data=${encrypt(JSON.stringify(v))} WHERE "user"=${user} AND id=${id}`;
  },
  async remove(user: string, id: number) {
    const s = await sql();
    await s`DELETE FROM body WHERE "user"=${user} AND id=${id}`;
  },
};

/** Exercise log. The memo is encrypted like every other free text. */
export const workouts = {
  /** The dates of the sessions in [from, to] (one per session), nothing else. */
  async dates(user: string, from: string, to: string): Promise<string[]> {
    const s = await sql();
    return ((await s`SELECT date FROM workout WHERE "user"=${user} AND date >= ${from} AND date <= ${to}`) as { date: string }[]).map((r) => r.date);
  },
  async range(user: string, from: string, to: string): Promise<WorkoutRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, kind, minutes, memo FROM workout
      WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date DESC, id DESC`) as WorkoutRow[];
    return rows.map((r) => ({ ...r, memo: decrypt(r.memo) }));
  },
  async add(user: string, date: string, kind: string, minutes: number, memo: string): Promise<number> {
    const s = await sql();
    const [r] = (await s`INSERT INTO workout ("user", date, kind, minutes, memo) VALUES (${user}, ${date}, ${kind}, ${minutes}, ${encrypt(memo)}) RETURNING id`) as { id: number }[];
    return r.id;
  },
  async update(user: string, id: number, f: { date: string; kind: string; minutes: number; memo: string }) {
    const s = await sql();
    await s`UPDATE workout SET date=${f.date}, kind=${f.kind}, minutes=${f.minutes}, memo=${encrypt(f.memo)} WHERE "user"=${user} AND id=${id}`;
  },
  async remove(user: string, id: number) {
    const s = await sql();
    await s`DELETE FROM workout WHERE "user"=${user} AND id=${id}`;
  },
};

export const settings = {
  /** Daily goals: water in ml, protein in g. */
  async intakeGoals(user: string): Promise<Record<IntakeKind, number>> {
    const s = await sql();
    const rows = (await s`SELECT water_goal, protein_goal FROM settings WHERE "user"=${user}`) as { water_goal: number; protein_goal: number }[];
    return { water: rows[0]?.water_goal ?? 2000, protein: rows[0]?.protein_goal ?? 100 };
  },
  async setWaterGoal(user: string, ml: number) {
    const s = await sql();
    await s`INSERT INTO settings ("user", water_goal) VALUES (${user}, ${ml}) ON CONFLICT ("user") DO UPDATE SET water_goal = EXCLUDED.water_goal`;
  },
  async setProteinGoal(user: string, g: number) {
    const s = await sql();
    await s`INSERT INTO settings ("user", protein_goal) VALUES (${user}, ${g}) ON CONFLICT ("user") DO UPDATE SET protein_goal = EXCLUDED.protein_goal`;
  },
  /** Spending goals for the pay month and the week (0 = none), and the first day they count ("" = always). */
  async budget(user: string): Promise<Budget> {
    const s = await sql();
    const rows = (await s`SELECT budget_month, budget_week, budget_from FROM settings WHERE "user"=${user}`) as { budget_month: number; budget_week: number; budget_from: string }[];
    return rows[0] ? { month: rows[0].budget_month, week: rows[0].budget_week, from: rows[0].budget_from } : NO_BUDGET;
  },
  async setBudget(user: string, b: Budget) {
    const s = await sql();
    await s`INSERT INTO settings ("user", budget_month, budget_week, budget_from) VALUES (${user}, ${b.month}, ${b.week}, ${b.from})
      ON CONFLICT ("user") DO UPDATE SET budget_month = EXCLUDED.budget_month, budget_week = EXCLUDED.budget_week, budget_from = EXCLUDED.budget_from`;
  },
  async workoutGoal(user: string): Promise<number> {
    const s = await sql();
    const rows = (await s`SELECT workout_goal FROM settings WHERE "user"=${user}`) as { workout_goal: number }[];
    return rows[0]?.workout_goal ?? 3;
  },
  async setWorkoutGoal(user: string, goal: number) {
    const s = await sql();
    await s`INSERT INTO settings ("user", workout_goal) VALUES (${user}, ${goal})
      ON CONFLICT ("user") DO UPDATE SET workout_goal = EXCLUDED.workout_goal`;
  },
  /** The money symbol the person chose ("" = follow the language). */
  async currency(user: string): Promise<string> {
    const s = await sql();
    const rows = (await s`SELECT currency FROM settings WHERE "user"=${user}`) as { currency: string }[];
    return rows[0]?.currency ?? "";
  },
  async setCurrency(user: string, code: string) {
    const s = await sql();
    await s`INSERT INTO settings ("user", currency) VALUES (${user}, ${code})
      ON CONFLICT ("user") DO UPDATE SET currency = EXCLUDED.currency`;
  },
  async monthStartDay(user: string): Promise<number> {
    const s = await sql();
    const rows = (await s`SELECT month_start_day FROM settings WHERE "user"=${user}`) as { month_start_day: number }[];
    return rows[0]?.month_start_day ?? 1;
  },
  /** Months whose pay period starts on another day than usual (the salary came early), e.g. { "2026-10": 23 }. */
  async startOverrides(user: string): Promise<StartOverrides> {
    const s = await sql();
    const rows = (await s`SELECT start_overrides FROM settings WHERE "user"=${user}`) as { start_overrides: string }[];
    try { return cleanOverrides(JSON.parse(rows[0]?.start_overrides || "{}")); } catch { return {}; }
  },
  /** Set (day 1..28) or clear (null) one month's start day. Only the latest 36 months are kept. */
  async setStartOverride(user: string, ym: string, day: number | null) {
    const cur = await this.startOverrides(user);
    if (day === null) delete cur[ym]; else cur[ym] = day;
    const kept = Object.fromEntries(Object.entries(cur).sort(([a], [b]) => b.localeCompare(a)).slice(0, 36));
    const s = await sql();
    await s`INSERT INTO settings ("user", start_overrides) VALUES (${user}, ${JSON.stringify(kept)})
      ON CONFLICT ("user") DO UPDATE SET start_overrides = EXCLUDED.start_overrides`;
  },
  /** Google calendar ids the person hid in Achievee. Stored encrypted (ids are often e-mail addresses). */
  async hiddenCalendars(user: string): Promise<string[]> {
    const s = await sql();
    const rows = (await s`SELECT hidden_calendars FROM settings WHERE "user"=${user}`) as { hidden_calendars: string }[];
    try { return parseHiddenCalendars(JSON.parse(decrypt(rows[0]?.hidden_calendars ?? "") || "[]")) ?? []; } catch { return []; }
  },
  async setHiddenCalendars(user: string, ids: readonly string[]) {
    const s = await sql();
    await s`INSERT INTO settings ("user", hidden_calendars) VALUES (${user}, ${encrypt(JSON.stringify(ids))})
      ON CONFLICT ("user") DO UPDATE SET hidden_calendars = EXCLUDED.hidden_calendars`;
  },
  async setMonthStartDay(user: string, day: number) {
    const s = await sql();
    await s`INSERT INTO settings ("user", month_start_day) VALUES (${user}, ${day})
      ON CONFLICT ("user") DO UPDATE SET month_start_day = EXCLUDED.month_start_day`;
  },
};

export type ReviewRow = { week: string; good: string; hard: string; plan: string; note: string };
type ReviewDb = { week_start: string; good: string; hard: string; plan: string; note: string };
const toReview = (r: ReviewDb): ReviewRow => ({ week: r.week_start, good: decrypt(r.good), hard: decrypt(r.hard), plan: decrypt(r.plan), note: decrypt(r.note) });

/** Sunday weekly review, one row per (user, Monday-of-week). All free text is encrypted at rest. */
export const reviews = {
  async get(user: string, week: string): Promise<ReviewRow | null> {
    const s = await sql();
    const rows = (await s`SELECT week_start, good, hard, plan, note FROM weekly_review WHERE "user"=${user} AND week_start=${week}`) as ReviewDb[];
    return rows[0] ? toReview(rows[0]) : null;
  },
  async list(user: string, limit = 12): Promise<ReviewRow[]> {
    const s = await sql();
    const rows = (await s`SELECT week_start, good, hard, plan, note FROM weekly_review WHERE "user"=${user} ORDER BY week_start DESC LIMIT ${limit}`) as ReviewDb[];
    return rows.map(toReview);
  },
  async upsert(user: string, r: ReviewRow) {
    const s = await sql();
    await s`INSERT INTO weekly_review ("user", week_start, good, hard, plan, note)
      VALUES (${user}, ${r.week}, ${encrypt(r.good)}, ${encrypt(r.hard)}, ${encrypt(r.plan)}, ${encrypt(r.note)})
      ON CONFLICT ("user", week_start) DO UPDATE SET good = EXCLUDED.good, hard = EXCLUDED.hard, plan = EXCLUDED.plan, note = EXCLUDED.note`;
  },
  async remove(user: string, week: string) {
    const s = await sql();
    await s`DELETE FROM weekly_review WHERE "user"=${user} AND week_start=${week}`;
  },
};

/**
 * Connected services (now only Google: its refresh token). The whole config is one encrypted JSON string;
 * it is only ever decrypted on the server and never sent to the browser.
 */
export const integrations = {
  /** One provider's config, or null when absent or unreadable. A broken ENCRYPTION_KEY is a deployment problem and still throws. */
  async get(user: string, provider: string): Promise<Record<string, string> | null> {
    const s = await sql();
    const rows = (await s`SELECT config FROM integration WHERE "user"=${user} AND provider=${provider}`) as { config: string }[];
    if (!rows[0]) return null;
    try { return JSON.parse(decrypt(rows[0].config)); } catch (e) {
      if (e instanceof EncryptionConfigError) throw e;
      return null;
    }
  },
  async save(user: string, provider: string, config: Record<string, string>) {
    const s = await sql();
    await s`INSERT INTO integration ("user", provider, config) VALUES (${user}, ${provider}, ${encrypt(JSON.stringify(config))})
      ON CONFLICT ("user", provider) DO UPDATE SET config = EXCLUDED.config`;
  },
  async remove(user: string, provider: string) {
    const s = await sql();
    await s`DELETE FROM integration WHERE "user"=${user} AND provider=${provider}`;
  },
};

/** Stable internal identity. users.id is the Google account id (sub), the same value every other table calls "user". */
export const identity = {
  /** Idempotent: safe to run on every sign-in. */
  async ensure(userId: string, provider: string, providerAccountId: string) {
    const s = await sql();
    await s.transaction([
      s`INSERT INTO users (id) VALUES (${userId}) ON CONFLICT DO NOTHING`,
      s`INSERT INTO accounts (provider, provider_account_id, user_id) VALUES (${provider}, ${providerAccountId}, ${userId}) ON CONFLICT DO NOTHING`,
    ]);
  },
};

type GoalDb = Omit<GoalRow, "text"> & { text: string };
const toGoal = (r: GoalDb): GoalRow => ({ ...r, text: decrypt(r.text) });

/** Day / week goals (scope + period_start; a week's period_start is its Monday). The text is encrypted at rest. */
export const goals = {
  /** [from, to] inclusive. */
  async range(user: string, scope: GoalScope, from: string, to: string): Promise<GoalRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, scope, period_start, text, done, position FROM goal
      WHERE "user"=${user} AND scope=${scope} AND period_start >= ${from} AND period_start <= ${to}
      ORDER BY period_start, position, id`) as GoalDb[];
    return rows.map(toGoal);
  },
  /** Appends after the last position. Returns null when the per-period hard limit is already reached. One statement, so the race window is small, but under READ COMMITTED concurrent requests are not serialized: the limit is a loose abuse guard (it can be exceeded by a few) and MAX(position)+1 can repeat (ordering stays deterministic via position, id). */
  async add(user: string, g: GoalCreate): Promise<GoalRow | null> {
    const s = await sql();
    const rows = (await s`INSERT INTO goal ("user", scope, period_start, text, position)
      SELECT ${user}::text, ${g.scope}::text, ${g.period_start}::text, ${encrypt(g.text)}::text, COALESCE(MAX(position) + 1, 0)
      FROM goal WHERE "user"=${user} AND scope=${g.scope} AND period_start=${g.period_start}
      HAVING COUNT(*) < ${GOAL_HARD_LIMIT}::int
      RETURNING id, scope, period_start, text, done, position`) as GoalDb[];
    return rows[0] ? toGoal(rows[0]) : null;
  },
  /** Partial update; null when the id does not exist for this user. */
  async update(user: string, p: GoalPatch): Promise<GoalRow | null> {
    const s = await sql();
    const text = p.text === undefined ? null : encrypt(p.text);
    const rows = (await s`UPDATE goal SET text=COALESCE(${text}::text, text), done=COALESCE(${p.done ?? null}::boolean, done),
      position=COALESCE(${p.position ?? null}::int, position)
      WHERE id=${p.id} AND "user"=${user}
      RETURNING id, scope, period_start, text, done, position`) as GoalDb[];
    return rows[0] ? toGoal(rows[0]) : null;
  },
  async remove(user: string, id: number): Promise<boolean> {
    const s = await sql();
    const rows = (await s`DELETE FROM goal WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
};

type TodoDb = Omit<TodoRow, "text"> & { text: string };
const toTodo = (r: TodoDb): TodoRow => ({ ...r, text: decrypt(r.text) });

/** Own (non-Google) todos, one row per item, keyed by calendar day. The text is encrypted at rest. */
export const todos = {
  /** [from, to] inclusive, ordered date → position → id. */
  async range(user: string, from: string, to: string): Promise<TodoRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, text, done, position FROM todo
      WHERE "user"=${user} AND date >= ${from} AND date <= ${to}
      ORDER BY date, position, id`) as TodoDb[];
    return rows.map(toTodo);
  },
  /** Only date + done for one month (no text, so no decryption): feeds the calendar's done/total counts. */
  async monthCounts(user: string, ym: string): Promise<TodoCountRow[]> {
    const s = await sql(), [a, b] = bounds(ym);
    return (await s`SELECT date, done FROM todo
      WHERE "user"=${user} AND date BETWEEN ${a} AND ${b}`) as TodoCountRow[];
  },
  /** Appends after the last position. Returns null when the per-day hard limit is already reached. One statement, so the race window is small, but under READ COMMITTED concurrent requests are not serialized: the limit is a loose abuse guard (it can be exceeded by a few) and MAX(position)+1 can repeat (ordering stays deterministic via position, id). */
  async add(user: string, t: TodoCreate): Promise<TodoRow | null> {
    const s = await sql();
    const rows = (await s`INSERT INTO todo ("user", date, text, position)
      SELECT ${user}::text, ${t.date}::text, ${encrypt(t.text)}::text, COALESCE(MAX(position) + 1, 0)
      FROM todo WHERE "user"=${user} AND date=${t.date}
      HAVING COUNT(*) < ${TODO_HARD_LIMIT}::int
      RETURNING id, date, text, done, position`) as TodoDb[];
    return rows[0] ? toTodo(rows[0]) : null;
  },
  /**
   * Partial update. null: no such id for this user. "full": the move target day already holds the hard limit.
   * Moving to another day without an explicit position appends at the end of that day; the limit is checked in the same statement (same loose, non-serialized guarantee as add).
   */
  async update(user: string, p: TodoPatch): Promise<TodoRow | "full" | null> {
    const s = await sql();
    const text = p.text === undefined ? null : encrypt(p.text);
    const date = p.date ?? null;
    const rows = (await s`UPDATE todo SET text=COALESCE(${text}::text, text), done=COALESCE(${p.done ?? null}::boolean, done),
      date=COALESCE(${date}::text, date),
      position=COALESCE(${p.position ?? null}::int, CASE WHEN ${date}::text IS NOT NULL AND ${date}::text <> date
        THEN (SELECT COALESCE(MAX(m.position) + 1, 0) FROM todo m WHERE m."user"=${user} AND m.date=${date}::text) ELSE position END)
      WHERE id=${p.id} AND "user"=${user}
        AND (${date}::text IS NULL OR ${date}::text = date
          OR (SELECT COUNT(*) FROM todo c WHERE c."user"=${user} AND c.date=${date}::text) < ${TODO_HARD_LIMIT}::int)
      RETURNING id, date, text, done, position`) as TodoDb[];
    if (rows[0]) return toTodo(rows[0]);
    if (date === null) return null;
    const owned = (await s`SELECT id FROM todo WHERE id=${p.id} AND "user"=${user}`) as { id: number }[];
    return owned.length > 0 ? "full" : null;
  },
  async remove(user: string, id: number): Promise<boolean> {
    const s = await sql();
    const rows = (await s`DELETE FROM todo WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
};

type NativeDb = { id: number; date: string; end_date?: string; all_day?: boolean; start_min: number; end_min: number; title: string; kind: string };
const toNative = (r: NativeDb): NativeEventRow => ({
  id: r.id, date: r.date, endDate: r.end_date && r.end_date > r.date ? r.end_date : r.date, allDay: r.all_day === true,
  startMin: r.start_min, endMin: r.end_min, title: decrypt(r.title), kind: r.kind === "plan" ? "plan" : "appointment",
});

/** Own calendar events (created in Achievee, shown beside the Google ones). The title is encrypted at rest. */
export const nativeEvents = {
  /** Events touching [from, to): `to` exclusive, like /api/events. A several-day event counts from any of its days. */
  async range(user: string, from: string, to: string): Promise<NativeEventRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, end_date, all_day, start_min, end_min, title, kind FROM native_event
      WHERE "user"=${user} AND date < ${to} AND GREATEST(date, end_date) >= ${from} ORDER BY date, start_min, id`) as NativeDb[];
    return rows.map(toNative);
  },
  /** One month (any day of it), for the day panel's event count and list. */
  async month(user: string, ym: string): Promise<NativeEventRow[]> {
    const s = await sql(), [a, b] = bounds(ym);
    const rows = (await s`SELECT id, date, end_date, all_day, start_min, end_min, title, kind FROM native_event
      WHERE "user"=${user} AND date <= ${b} AND GREATEST(date, end_date) >= ${a} ORDER BY date, start_min, id`) as NativeDb[];
    return rows.map(toNative);
  },
  /** Returns null when the per-day hard limit is already reached (a loose abuse guard, like todos). */
  async add(user: string, e: NativeEventCreate): Promise<NativeEventRow | null> {
    const s = await sql();
    const rows = (await s`INSERT INTO native_event ("user", date, end_date, all_day, start_min, end_min, title, kind)
      SELECT ${user}::text, ${e.date}::text, ${e.endDate ?? e.date}::text, ${e.allDay === true}::boolean, ${e.startMin}::int, ${e.endMin}::int, ${encrypt(e.title)}::text, ${e.kind}::text
      FROM native_event WHERE "user"=${user} AND date=${e.date}
      HAVING COUNT(*) < ${NATIVE_EVENT_HARD_LIMIT}::int
      RETURNING id, date, end_date, all_day, start_min, end_min, title, kind`) as NativeDb[];
    return rows[0] ? toNative(rows[0]) : null;
  },
  /** Partial update; null when there is no such event for this user. */
  async update(user: string, p: NativeEventPatch): Promise<NativeEventRow | null> {
    const s = await sql();
    const title = p.title === undefined ? null : encrypt(p.title);
    // a new first day without a last one (a timed event dragged to another day) makes it a one-day event again
    const rows = (await s`UPDATE native_event SET title=COALESCE(${title}::text, title), date=COALESCE(${p.date ?? null}::text, date),
      end_date=COALESCE(${p.endDate ?? p.date ?? null}::text, end_date), all_day=COALESCE(${p.allDay ?? null}::boolean, all_day),
      start_min=COALESCE(${p.startMin ?? null}::int, start_min), end_min=COALESCE(${p.endMin ?? null}::int, end_min),
      kind=COALESCE(${p.kind ?? null}::text, kind)
      WHERE id=${p.id} AND "user"=${user}
      RETURNING id, date, end_date, all_day, start_min, end_min, title, kind`) as NativeDb[];
    return rows[0] ? toNative(rows[0]) : null;
  },
  async remove(user: string, id: number): Promise<boolean> {
    const s = await sql();
    const rows = (await s`DELETE FROM native_event WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
  /** Sets the kind of every event with exactly this title (decrypted and compared here); returns how many changed. */
  async setKindByTitle(user: string, title: string, kind: EventKind): Promise<number> {
    const s = await sql();
    const rows = (await s`SELECT id, title FROM native_event WHERE "user"=${user} AND kind <> ${kind}`) as { id: number; title: string }[];
    const ids = rows.filter((r) => decrypt(r.title).trim() === title).map((r) => r.id);
    if (ids.length === 0) return 0;
    const done = (await s`UPDATE native_event SET kind=${kind} WHERE "user"=${user} AND id = ANY(${ids}::int[]) RETURNING id`) as { id: number }[];
    return done.length;
  },
};

import { SEARCH_ROW_LIMIT, type SearchCandidate, type SearchType } from "./search";

/**
 * Plaintext, or null when this one value cannot be decrypted (GCM authentication failure / tampered or malformed ciphertext).
 * A configuration error (missing or malformed ENCRYPTION_KEY) is rethrown: it affects every row and must surface as a failure.
 */
function tryDecrypt(v: string): string | null {
  try { return decrypt(v ?? ""); } catch (e) {
    if (e instanceof EncryptionConfigError) throw e;
    return null;
  }
}
type Decrypted = { items: SearchCandidate[]; skipped: number };
function toDecrypted(type: SearchType, rows: { date: string; text: string; scope?: GoalScope }[]): Decrypted {
  return rows.reduce<Decrypted>((acc, r) => {
    const text = tryDecrypt(r.text);
    if (text === null) return { ...acc, skipped: acc.skipped + 1 };
    if (!text) return acc;
    const item: SearchCandidate = r.scope ? { type, date: r.date, text, scope: r.scope } : { type, date: r.date, text };
    return { ...acc, items: [...acc.items, item] };
  }, { items: [], skipped: 0 });
}
/** Single logging point: a fixed message and a count only, never a query, plaintext or ciphertext. */
function warnSkipped(count: number): void {
  if (count > 0) console.warn("search: skipped undecryptable rows", count);
}
type TextRow = { date: string; text: string };
type GoalTextRow = { scope: GoalScope; period_start: string; text: string };
const rowsOf = async <T>(q: PromiseLike<unknown>): Promise<T[]> => (await q) as T[];
/**
 * Raw material for /api/search: the newest SEARCH_ROW_LIMIT rows per table (encrypted columns cannot be filtered in SQL),
 * decrypted. Every query is scoped by "user". Emotions and body (InBody) data are deliberately not read.
 */
export const search = {
  async candidates(user: string): Promise<SearchCandidate[]> {
    const s = await sql(), n = SEARCH_ROW_LIMIT;
    const [diaryR, expenseR, incomeR, savingR, workoutR, goalR, todoR] = await Promise.all([
      rowsOf<TextRow>(s`SELECT date, body AS text FROM diary WHERE "user"=${user} AND body <> '' ORDER BY date DESC LIMIT ${n}`),
      rowsOf<TextRow>(s`SELECT date, memo AS text FROM expense WHERE "user"=${user} AND memo <> '' ORDER BY date DESC, id DESC LIMIT ${n}`),
      rowsOf<TextRow>(s`SELECT date, memo AS text FROM income WHERE "user"=${user} AND memo <> '' ORDER BY date DESC, id DESC LIMIT ${n}`),
      rowsOf<TextRow>(s`SELECT date, memo AS text FROM saving WHERE "user"=${user} AND memo <> '' ORDER BY date DESC, id DESC LIMIT ${n}`),
      rowsOf<TextRow>(s`SELECT date, memo AS text FROM workout WHERE "user"=${user} AND memo <> '' ORDER BY date DESC, id DESC LIMIT ${n}`),
      rowsOf<GoalTextRow>(s`SELECT scope, period_start, text FROM goal WHERE "user"=${user} ORDER BY period_start DESC, id DESC LIMIT ${n}`),
      rowsOf<TextRow>(s`SELECT date, text FROM todo WHERE "user"=${user} ORDER BY date DESC, id DESC LIMIT ${n}`),
    ]);
    const parts = [
      toDecrypted("goal", goalR.map((g) => ({ date: g.period_start, text: g.text, scope: g.scope }))),
      toDecrypted("todo", todoR),
      toDecrypted("diary", diaryR), toDecrypted("expense", expenseR), toDecrypted("income", incomeR),
      toDecrypted("saving", savingR), toDecrypted("workout", workoutR),
    ];
    warnSkipped(parts.reduce((n, p) => n + p.skipped, 0));
    return parts.flatMap((p) => p.items);
  },
};

export type PushSubRow = { endpoint: string; user: string; p256dh: string; auth: string; tz: string; locale: string; lastSent: string };

/** Browser push subscriptions for the evening reminder. The endpoint is a bearer URL, so it is only ever read server-side. */
export const pushSubs = {
  async add(user: string, sub: { endpoint: string; p256dh: string; auth: string }, tz: string, locale: string) {
    const s = await sql();
    await s`INSERT INTO push_sub (endpoint, "user", p256dh, auth, tz, locale) VALUES (${sub.endpoint}, ${user}, ${sub.p256dh}, ${sub.auth}, ${tz}, ${locale})
      ON CONFLICT (endpoint) DO UPDATE SET "user" = EXCLUDED."user", p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, tz = EXCLUDED.tz, locale = EXCLUDED.locale`;
  },
  async remove(user: string, endpoint: string) {
    const s = await sql();
    await s`DELETE FROM push_sub WHERE "user"=${user} AND endpoint=${endpoint}`;
  },
  async all(): Promise<PushSubRow[]> {
    const s = await sql();
    const rows = (await s`SELECT endpoint, "user", p256dh, auth, tz, locale, last_sent FROM push_sub`) as (Omit<PushSubRow, "lastSent"> & { last_sent: string })[];
    return rows.map(({ last_sent, ...r }) => ({ ...r, lastSent: last_sent }));
  },
  async markSent(endpoint: string, date: string) {
    const s = await sql();
    await s`UPDATE push_sub SET last_sent=${date} WHERE endpoint=${endpoint}`;
  },
  async count(): Promise<number> {
    const s = await sql();
    return ((await s`SELECT count(*)::int AS n FROM push_sub`) as { n: number }[])[0].n;
  },
  async drop(endpoint: string) {
    const s = await sql();
    await s`DELETE FROM push_sub WHERE endpoint=${endpoint}`;
  },
};

/**
 * Everything the monthly growth view counts, up to the end of one month: dates and numbers only.
 * Diary text is decrypted only to tell a written day from an empty one; it never leaves this function.
 */
export const growth = {
  async upTo(user: string, ym: string): Promise<import("./growth").GrowthInput> {
    const s = await sql(), end = bounds(ym)[1];
    const [todoRows, goalRows, woRows, diaryRows, savingRows] = await Promise.all([
      s`SELECT date FROM todo WHERE "user"=${user} AND done AND date <= ${end}`,
      s`SELECT period_start FROM goal WHERE "user"=${user} AND done AND period_start <= ${end}`,
      s`SELECT date, minutes FROM workout WHERE "user"=${user} AND date <= ${end}`,
      s`SELECT date, body, emotions FROM diary WHERE "user"=${user} AND date <= ${end}`,
      s`SELECT date, amount FROM saving WHERE "user"=${user} AND date <= ${end}`,
    ]) as [{ date: string }[], { period_start: string }[], { date: string; minutes: number }[], { date: string; body: string; emotions: string }[], { date: string; amount: number }[]];
    const diary = diaryRows.map((r) => ({ date: r.date, ids: splitIds(r.emotions), written: decrypt(r.body ?? "").trim() !== "" }))
      .filter((r) => r.written || r.ids.length > 0).map(({ date, ids }) => ({ date, ids }));
    return {
      todos: todoRows.map((r) => r.date),
      goals: goalRows.map((r) => r.period_start),
      workouts: woRows.map((r) => ({ date: r.date, minutes: Number(r.minutes) })),
      diary,
      savings: savingRows.map((r) => ({ date: r.date, amount: Number(r.amount) })),
    };
  },
};

/** Mallow's monthly letters: one per month, in the language it was written in. */
export const letters = {
  async get(user: string, ym: string): Promise<{ locale: string; pages: string[] } | null> {
    const s = await sql();
    const rows = (await s`SELECT locale, pages FROM monthly_letter WHERE "user"=${user} AND ym=${ym}`) as { locale: string; pages: string }[];
    if (!rows.length) return null;
    try {
      const pages = JSON.parse(decrypt(rows[0].pages));
      return Array.isArray(pages) ? { locale: rows[0].locale, pages: pages.filter((p): p is string => typeof p === "string") } : null;
    } catch { return null; }
  },
  async save(user: string, ym: string, locale: string, pages: string[]) {
    const s = await sql();
    await s`INSERT INTO monthly_letter ("user", ym, locale, pages) VALUES (${user}, ${ym}, ${locale}, ${encrypt(JSON.stringify(pages))})
      ON CONFLICT ("user", ym) DO UPDATE SET locale = EXCLUDED.locale, pages = EXCLUDED.pages, created_at = now()`;
  },
};
