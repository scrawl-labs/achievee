import { neon } from "@neondatabase/serverless";
import { cleanOverrides, type StartOverrides } from "./period";
import { NO_BUDGET, type Budget } from "./budget";
import { decrypt, encrypt, EncryptionConfigError, fingerprint } from "./crypto";
import { parseHiddenCalendars } from "./calendarSources";
import { knownIds } from "./emotions";
import { MAX_AFTER, type Area, type Precision, type RoadInput, type RoadItem } from "./roadmap";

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
    // the week's "one thing" (at most one per week) and how long a goal should take in all (minutes, 0 = not set)
    s`ALTER TABLE goal ADD COLUMN IF NOT EXISTS one BOOLEAN NOT NULL DEFAULT false`,
    s`ALTER TABLE goal ADD COLUMN IF NOT EXISTS minutes INTEGER NOT NULL DEFAULT 0`,
    // "do": done at times set aside; "keep": kept up day by day, ticked on the days it was done (goal_check)
    s`ALTER TABLE goal ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'do'`,
    s`CREATE TABLE IF NOT EXISTS goal_check (
      "user" TEXT NOT NULL, goal_id INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY ("user", goal_id, date))`,
    s`CREATE TABLE IF NOT EXISTS todo (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE,
      position INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS todo_user_date ON todo ("user", date)`,
    s`CREATE TABLE IF NOT EXISTS native_event (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, date TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL,
      title TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS native_event_user_date ON native_event ("user", date)`,
    // "every week": a plan block that comes back on a weekday (0 = Sunday) at the same time. The title is encrypted.
    s`CREATE TABLE IF NOT EXISTS weekly_plan (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, title TEXT NOT NULL, dow INTEGER NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS weekly_plan_user ON weekly_plan ("user")`,
    // an appointment (shown in Upcoming) or a plan block (a time slot you set yourself); rows from before are appointments
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'appointment'`,
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS end_date TEXT NOT NULL DEFAULT ''`, // '' (rows from before): the same day as date
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS all_day BOOLEAN NOT NULL DEFAULT false`,
    // a plan block, after its time: done / over (took extra_min longer) / missed; '' = not told
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT ''`,
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS extra_min INTEGER NOT NULL DEFAULT 0`,
    s`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    // Mallow's monthly letter, written once per month (pages are kept encrypted)
    s`CREATE TABLE IF NOT EXISTS monthly_letter (
      "user" TEXT NOT NULL, ym TEXT NOT NULL, locale TEXT NOT NULL, pages TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY ("user", ym))`,
    s`CREATE TABLE IF NOT EXISTS accounts (
      provider TEXT NOT NULL, provider_account_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (provider, provider_account_id))`,
    // the month check's answers ("this is variable", "none this period"), keyed by a fingerprint of the memo, never the memo
    s`CREATE TABLE IF NOT EXISTS money_note ("user" TEXT NOT NULL, fp TEXT NOT NULL, scope TEXT NOT NULL, PRIMARY KEY ("user", fp, scope))`,
    // saving goals: short (a trip), mid (a deposit for a lease), long (a home, retirement). The name is encrypted.
    s`CREATE TABLE IF NOT EXISTS money_goal (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, name TEXT NOT NULL, tier TEXT NOT NULL, target INTEGER NOT NULL DEFAULT 0, due TEXT NOT NULL DEFAULT '',
      base_saving INTEGER NOT NULL DEFAULT 0, base_invest INTEGER NOT NULL DEFAULT 0, invest_value INTEGER, done INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`ALTER TABLE saving ADD COLUMN IF NOT EXISTS goal_id INTEGER`,
    // one row can count toward several goals at once (a 100M goal and this year's 30M one grow together). Kept sorted;
    // goal_id stays as goal_ids[1], so the copy from the old single column below only ever touches rows from before.
    s`ALTER TABLE saving ADD COLUMN IF NOT EXISTS goal_ids INTEGER[] NOT NULL DEFAULT '{}'`,
    s`UPDATE saving SET goal_ids = ARRAY[goal_id] WHERE goal_id IS NOT NULL AND cardinality(goal_ids) = 0`,
    s`ALTER TABLE settings ADD COLUMN IF NOT EXISTS saving_goal INTEGER NOT NULL DEFAULT 0`,
    // on the roadmap a saving goal can come after other goals too (ids as in roadmap.after)
    s`ALTER TABLE money_goal ADD COLUMN IF NOT EXISTS road_after INTEGER[] NOT NULL DEFAULT '{}'`,
    // the roadmap: goals on a timeline, ten years out down to this quarter. The title is encrypted. "after" holds the goals
    // this one comes after: a roadmap goal's id, or a saving goal's id made negative.
    s`CREATE TABLE IF NOT EXISTS roadmap (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, title TEXT NOT NULL, area TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL DEFAULT '',
      prec TEXT NOT NULL DEFAULT 'month', after INTEGER[] NOT NULL DEFAULT '{}', done BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS roadmap_user ON roadmap ("user")`,
    // the roadmap goal a week's goal serves (0 = none; negative = a saving goal)
    s`ALTER TABLE goal ADD COLUMN IF NOT EXISTS road INTEGER NOT NULL DEFAULT 0`,
    // routines: something done on set weekdays over a stretch of days, put in by itself (see lib/routines). The title is
    // encrypted. dows: 0 = Sunday; no time: start_min = -1; until '' = no end; fill_from: the day it was made or last changed.
    s`CREATE TABLE IF NOT EXISTS routine (
      id SERIAL PRIMARY KEY, "user" TEXT NOT NULL, title TEXT NOT NULL, dows INTEGER[] NOT NULL, start_min INTEGER NOT NULL DEFAULT -1,
      end_min INTEGER NOT NULL DEFAULT -1, "from" TEXT NOT NULL, until TEXT NOT NULL DEFAULT '', fill_from TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    s`CREATE INDEX IF NOT EXISTS routine_user ON routine ("user")`,
    // each (routine, day) put in once, so a day deleted by hand stays deleted
    s`CREATE TABLE IF NOT EXISTS routine_made ("user" TEXT NOT NULL, routine INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY ("user", routine, date))`,
    // the routine a to-do or a plan block was put in by (0 = none)
    s`ALTER TABLE todo ADD COLUMN IF NOT EXISTS routine INTEGER NOT NULL DEFAULT 0`,
    s`ALTER TABLE native_event ADD COLUMN IF NOT EXISTS routine INTEGER NOT NULL DEFAULT 0`,
  ]).catch((e) => { _ready = undefined; throw e; });
  await _ready;
  return s;
}

const bounds = (ym: string) => [`${ym}-01`, `${ym}-31`] as const;

export type DiaryRow = { date: string; mood: string | null; body: string; emotions: string[] };
type DiaryDb = { date: string; mood: string | null; body: string; emotions: string };
/** emotion word ids, stored as one encrypted comma-separated string */
// only words the app knows: anything else stored there would show up on screen as a raw id
const splitIds = (v: string) => knownIds(decrypt(v ?? "").split(",").filter(Boolean));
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
    s`DELETE FROM income WHERE "user"=${user}`, s`DELETE FROM saving WHERE "user"=${user}`, s`DELETE FROM workout WHERE "user"=${user}`, s`DELETE FROM body WHERE "user"=${user}`, s`DELETE FROM intake WHERE "user"=${user}`, s`DELETE FROM settings WHERE "user"=${user}`, s`DELETE FROM weekly_review WHERE "user"=${user}`, s`DELETE FROM goal WHERE "user"=${user}`, s`DELETE FROM goal_check WHERE "user"=${user}`, s`DELETE FROM todo WHERE "user"=${user}`, s`DELETE FROM native_event WHERE "user"=${user}`, s`DELETE FROM weekly_plan WHERE "user"=${user}`, s`DELETE FROM integration WHERE "user"=${user}`, s`DELETE FROM push_sub WHERE "user"=${user}`, s`DELETE FROM monthly_letter WHERE "user"=${user}`, s`DELETE FROM money_note WHERE "user"=${user}`, s`DELETE FROM money_goal WHERE "user"=${user}`, s`DELETE FROM roadmap WHERE "user"=${user}`, s`DELETE FROM routine WHERE "user"=${user}`, s`DELETE FROM routine_made WHERE "user"=${user}`,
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
  /** File the given rows as fixed costs (the month check's "move to fixed"). Only the user's own rows change. */
  async setFixed(user: string, ids: readonly number[]) {
    if (!ids.length) return;
    const s = await sql();
    await s`UPDATE expense SET category='fixed' WHERE "user"=${user} AND id = ANY(${[...ids]}::int[])`;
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
import { isOutcome, NATIVE_EVENT_HARD_LIMIT, type EventKind, type NativeEventCreate, type NativeEventPatch, type NativeEventRow } from "./nativeEvents";
import { groupWeekly } from "./weekly";
import { daysOn, fillWindow, ROUTINE_MAX, timed, type RoutineInput, type RoutineRow } from "./routines";
import { sameTitle } from "./weekPlan";
import { addDays } from "./dates";
import { GOAL_HARD_LIMIT, type GoalCreate, type GoalPatch, type GoalRow, type GoalScope } from "./goals";
export type SavingRow = { id: number; date: string; kind: "saving" | "invest"; memo: string; amount: number; goals: number[] };

/** Money set aside: kept apart from expenses so investing a fixed amount is not counted as spending. */
export const savings = {
  /** [from, to) without the memo, for totals and trends. */
  async slim(user: string, from: string, to: string): Promise<{ date: string; amount: number }[]> {
    const s = await sql();
    return (await s`SELECT date, amount FROM saving WHERE "user"=${user} AND date >= ${from} AND date < ${to}`) as { date: string; amount: number }[];
  },
  async range(user: string, from: string, to: string): Promise<SavingRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, kind, memo, amount, goal_ids FROM saving
      WHERE "user"=${user} AND date >= ${from} AND date < ${to} ORDER BY date DESC, id DESC`) as (Omit<SavingRow, "goals"> & { goal_ids: number[] | null })[];
    return rows.map(({ goal_ids, ...r }) => ({ ...r, memo: decrypt(r.memo), goals: (goal_ids ?? []).map(Number) }));
  },
  /** Only the user's own goals count, sorted; any other id is dropped. */
  async ownGoals(user: string, goals: readonly number[]): Promise<number[]> {
    if (goals.length === 0) return [];
    const s = await sql();
    const rows = (await s`SELECT id FROM money_goal WHERE "user"=${user} AND id = ANY(${[...goals]}::int[])`) as { id: number }[];
    const mine = new Set(rows.map((r) => Number(r.id)));
    return [...new Set(goals)].filter((g) => mine.has(g)).sort((a, b) => a - b);
  },
  async add(user: string, date: string, kind: string, memo: string, amount: number, goals: readonly number[] = []) {
    const s = await sql(), g = await this.ownGoals(user, goals);
    await s`INSERT INTO saving ("user", date, kind, memo, amount, goal_id, goal_ids) VALUES (${user}, ${date}, ${kind}, ${encrypt(memo)}, ${amount}, ${g[0] ?? null}, ${g}::int[])`;
  },
  async update(user: string, id: number, f: { date: string; kind: string; memo: string; amount: number; goals?: readonly number[] }) {
    const s = await sql();
    if (f.goals === undefined) {
      await s`UPDATE saving SET date=${f.date}, kind=${f.kind}, memo=${encrypt(f.memo)}, amount=${f.amount} WHERE "user"=${user} AND id=${id}`;
      return;
    }
    const g = await this.ownGoals(user, f.goals);
    await s`UPDATE saving SET date=${f.date}, kind=${f.kind}, memo=${encrypt(f.memo)}, amount=${f.amount}, goal_id=${g[0] ?? null}, goal_ids=${g}::int[] WHERE "user"=${user} AND id=${id}`;
  },
  /**
   * Per goal (null = no goal): all-time savings and investing put in, plus what went in during [recentFrom, curFrom) and [curFrom, curTo).
   * A row filed under several goals counts in full toward each. Amounts only, no memo.
   */
  async goalSums(user: string, recentFrom: string, curFrom: string, curTo: string): Promise<GoalSumRow[]> {
    const s = await sql();
    const rows = (await s`SELECT g AS goal_id,
        COALESCE(SUM(amount) FILTER (WHERE kind = 'saving'), 0)::float8 AS saving,
        COALESCE(SUM(amount) FILTER (WHERE kind = 'invest'), 0)::float8 AS invest,
        COALESCE(SUM(amount) FILTER (WHERE date >= ${recentFrom} AND date < ${curFrom}), 0)::float8 AS recent,
        COALESCE(SUM(amount) FILTER (WHERE date >= ${curFrom} AND date < ${curTo}), 0)::float8 AS current
      FROM saving LEFT JOIN LATERAL unnest(goal_ids) AS g ON true WHERE "user"=${user} GROUP BY g`) as { goal_id: number | null; saving: number; invest: number; recent: number; current: number }[];
    return rows.map((r) => ({ goal: r.goal_id === null ? null : Number(r.goal_id), saving: Number(r.saving), invest: Number(r.invest), recent: Number(r.recent), current: Number(r.current) }));
  },
  /**
   * Money filed under goals, by the set of goals it went to: this period's amount per set, and how much was counted more
   * than once all told (a row under two goals counts toward both), so totals across goals can take it off again.
   */
  async goalSets(user: string, curFrom: string, curTo: string): Promise<GoalSets> {
    const s = await sql();
    const rows = (await s`SELECT goal_ids,
        COALESCE(SUM(amount) FILTER (WHERE date >= ${curFrom} AND date < ${curTo}), 0)::float8 AS current,
        COALESCE(SUM(amount * (cardinality(goal_ids) - 1)) FILTER (WHERE kind = 'saving'), 0)::float8 AS dup_saving,
        COALESCE(SUM(amount * (cardinality(goal_ids) - 1)) FILTER (WHERE kind = 'invest'), 0)::float8 AS dup_invest
      FROM saving WHERE "user"=${user} AND cardinality(goal_ids) > 0 GROUP BY goal_ids`) as { goal_ids: number[]; current: number; dup_saving: number; dup_invest: number }[];
    return {
      sets: rows.filter((r) => Number(r.current) > 0).map((r) => ({ goals: r.goal_ids.map(Number), current: Number(r.current) })),
      shared: { saving: rows.reduce((n, r) => n + Number(r.dup_saving), 0), invest: rows.reduce((n, r) => n + Number(r.dup_invest), 0) },
    };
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
    const rows = (await s`SELECT id, scope, period_start, text, done, position, one, minutes, kind, road FROM goal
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
      RETURNING id, scope, period_start, text, done, position, one, minutes, kind, road`) as GoalDb[];
    return rows[0] ? toGoal(rows[0]) : null;
  },
  /** Partial update; null when the id does not exist for this user. */
  async update(user: string, p: GoalPatch): Promise<GoalRow | null> {
    const s = await sql();
    const text = p.text === undefined ? null : encrypt(p.text);
    // a new "one thing" takes the place of the week's old one
    if (p.one) await s`UPDATE goal SET one=false WHERE "user"=${user} AND one AND id<>${p.id}
      AND (scope, period_start) = (SELECT scope, period_start FROM goal WHERE id=${p.id} AND "user"=${user})`;
    const rows = (await s`UPDATE goal SET text=COALESCE(${text}::text, text), done=COALESCE(${p.done ?? null}::boolean, done),
      position=COALESCE(${p.position ?? null}::int, position), one=COALESCE(${p.one ?? null}::boolean, one),
      minutes=COALESCE(${p.minutes ?? null}::int, minutes), kind=COALESCE(${p.kind ?? null}::text, kind),
      road=COALESCE(${p.road ?? null}::int, road)
      WHERE id=${p.id} AND "user"=${user}
      RETURNING id, scope, period_start, text, done, position, one, minutes, kind, road`) as GoalDb[];
    return rows[0] ? toGoal(rows[0]) : null;
  },
  async remove(user: string, id: number): Promise<boolean> {
    const s = await sql();
    const rows = (await s`DELETE FROM goal WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    if (rows.length > 0) await s`DELETE FROM goal_check WHERE "user"=${user} AND goal_id=${id}`;
    return rows.length > 0;
  },
};

/** The days a "keep" goal was done: one row per goal and day, no text. */
export const goalChecks = {
  /** [from, to] inclusive. */
  async range(user: string, from: string, to: string): Promise<{ goal: number; date: string }[]> {
    const s = await sql();
    const rows = (await s`SELECT goal_id, date FROM goal_check WHERE "user"=${user} AND date >= ${from} AND date <= ${to} ORDER BY date, goal_id`) as { goal_id: number; date: string }[];
    return rows.map((r) => ({ goal: Number(r.goal_id), date: r.date }));
  },
  /** Only for the user's own goal; false when it is not theirs. */
  async set(user: string, goal: number, date: string, on: boolean): Promise<boolean> {
    const s = await sql();
    const mine = (await s`SELECT id FROM goal WHERE id=${goal} AND "user"=${user}`) as { id: number }[];
    if (mine.length === 0) return false;
    if (on) await s`INSERT INTO goal_check ("user", goal_id, date) VALUES (${user}, ${goal}, ${date}) ON CONFLICT DO NOTHING`;
    else await s`DELETE FROM goal_check WHERE "user"=${user} AND goal_id=${goal} AND date=${date}`;
    return true;
  },
};

type TodoDb = Omit<TodoRow, "text" | "routine"> & { text: string; routine?: number };
const toTodo = ({ routine, ...r }: TodoDb): TodoRow => ({ ...r, text: decrypt(r.text), ...(routine ? { routine: Number(routine) } : {}) });

/** Own (non-Google) todos, one row per item, keyed by calendar day. The text is encrypted at rest. */
export const todos = {
  /** [from, to] inclusive, ordered date → position → id. */
  async range(user: string, from: string, to: string): Promise<TodoRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, text, done, position, routine FROM todo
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
    const rows = (await s`INSERT INTO todo ("user", date, text, position, routine)
      SELECT ${user}::text, ${t.date}::text, ${encrypt(t.text)}::text, COALESCE(MAX(position) + 1, 0), ${t.routine ?? 0}::int
      FROM todo WHERE "user"=${user} AND date=${t.date}
      HAVING COUNT(*) < ${TODO_HARD_LIMIT}::int
      RETURNING id, date, text, done, position, routine`) as TodoDb[];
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
      RETURNING id, date, text, done, position, routine`) as TodoDb[];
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

type NativeDb = { id: number; date: string; end_date?: string; all_day?: boolean; start_min: number; end_min: number; title: string; kind: string; outcome?: string; extra_min?: number; routine?: number };
const toNative = (r: NativeDb): NativeEventRow => ({
  id: r.id, date: r.date, endDate: r.end_date && r.end_date > r.date ? r.end_date : r.date, allDay: r.all_day === true,
  startMin: r.start_min, endMin: r.end_min, title: decrypt(r.title), kind: r.kind === "plan" ? "plan" : "appointment",
  ...(isOutcome(r.outcome) ? { outcome: r.outcome, extraMin: r.extra_min ?? 0 } : {}),
  ...(r.routine ? { routine: Number(r.routine) } : {}),
});

/** Own calendar events (created in Achievee, shown beside the Google ones). The title is encrypted at rest. */
type RoutineDb = { id: number; title: string; dows: number[]; start_min: number; end_min: number; from: string; until: string; fill_from: string };
const toRoutine = (r: RoutineDb): RoutineRow & { fillFrom: string } => ({
  id: r.id, title: decrypt(r.title), dows: (r.dows ?? []).map(Number), startMin: r.start_min, endMin: r.end_min, from: r.from, until: r.until, fillFrom: r.fill_from,
});

/** Routines (see lib/routines). The title is encrypted at rest. */
export const routines = {
  /** The old "every week" templates become timed routines once (the DELETE … RETURNING makes only one caller do it). */
  async adoptWeekly(user: string, today: string): Promise<void> {
    const s = await sql();
    const old = (await s`DELETE FROM weekly_plan WHERE "user"=${user} RETURNING id, title, dow, start_min, end_min`) as { id: number; title: string; dow: number; start_min: number; end_min: number }[];
    if (old.length === 0) return;
    const groups = groupWeekly(old.map((r) => ({ id: r.id, title: decrypt(r.title), dow: r.dow, startMin: r.start_min, endMin: r.end_min })));
    for (const g of groups) {
      await s`INSERT INTO routine ("user", title, dows, start_min, end_min, "from", until, fill_from)
        VALUES (${user}, ${encrypt(g.title)}, ${g.dows}::int[], ${g.startMin}, ${g.endMin}, ${today}, '', ${today})`;
    }
  },
  async list(user: string): Promise<(RoutineRow & { fillFrom: string })[]> {
    const s = await sql();
    const rows = (await s`SELECT id, title, dows, start_min, end_min, "from", until, fill_from FROM routine WHERE "user"=${user} ORDER BY id`) as RoutineDb[];
    return rows.map(toRoutine);
  },
  /** Null when the user already has ROUTINE_MAX. */
  async add(user: string, r: RoutineInput, today: string): Promise<RoutineRow | null> {
    const s = await sql();
    const rows = (await s`INSERT INTO routine ("user", title, dows, start_min, end_min, "from", until, fill_from)
      SELECT ${user}::text, ${encrypt(r.title)}::text, ${r.dows}::int[], ${r.startMin}::int, ${r.endMin}::int, ${r.from}::text, ${r.until}::text, ${today}::text
      FROM routine WHERE "user"=${user} HAVING COUNT(*) < ${ROUTINE_MAX}::int
      RETURNING id`) as { id: number }[];
    return rows[0] ? { id: rows[0].id, ...r } : null;
  },
  /**
   * What it put in from today on and nobody touched goes (a to-do not done; a block still at the routine's time and not
   * told about), and from today the days are put in again as it is now. Days before today are left as they are.
   */
  async clearAhead(user: string, id: number, today: string): Promise<boolean> {
    const s = await sql();
    const mine = (await s`SELECT start_min, end_min FROM routine WHERE id=${id} AND "user"=${user}`) as { start_min: number; end_min: number }[];
    if (mine.length === 0) return false;
    const { start_min, end_min } = mine[0];
    if (start_min >= 0) {
      const gone = (await s`DELETE FROM native_event WHERE "user"=${user} AND routine=${id} AND date >= ${today} AND outcome = ''
        AND start_min=${start_min} AND end_min=${end_min} RETURNING date`) as { date: string }[];
      const dates = gone.map((g) => g.date);
      if (dates.length) await s`DELETE FROM todo WHERE "user"=${user} AND routine=${id} AND done = false AND date = ANY(${dates}::text[])`;
    } else await s`DELETE FROM todo WHERE "user"=${user} AND routine=${id} AND done = false AND date >= ${today}`;
    await s`DELETE FROM routine_made WHERE "user"=${user} AND routine=${id} AND date >= ${today}`;
    return true;
  },
  async update(user: string, id: number, r: RoutineInput, today: string): Promise<RoutineRow | null> {
    if (!(await routines.clearAhead(user, id, today))) return null;
    const s = await sql();
    const rows = (await s`UPDATE routine SET title=${encrypt(r.title)}, dows=${r.dows}::int[], start_min=${r.startMin}, end_min=${r.endMin},
      "from"=${r.from}, until=${r.until}, fill_from=${today} WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    return rows[0] ? { id, ...r } : null;
  },
  async remove(user: string, id: number, today: string): Promise<boolean> {
    if (!(await routines.clearAhead(user, id, today))) return false;
    const s = await sql();
    await s`DELETE FROM routine WHERE id=${id} AND "user"=${user}`;
    await s`DELETE FROM routine_made WHERE "user"=${user} AND routine=${id}`;
    return true;
  },
  /**
   * Puts in the routines' days in [from, to] not put in yet (see fillWindow), each (routine, day) once. A day that already
   * has a to-do (or, for a timed routine, a block) with the same title gets nothing more. Returns how many things it added.
   */
  async fill(user: string, from: string, to: string, today: string): Promise<number> {
    await routines.adoptWeekly(user, today);
    const all = await routines.list(user);
    if (all.length === 0) return 0;
    const s = await sql();
    const claimed: { r: RoutineRow; date: string }[] = [];
    for (const r of all) {
      const w = fillWindow(from, to, today, r.fillFrom);
      const days = w ? daysOn(r, w[0], w[1]) : [];
      if (days.length === 0) continue;
      const got = (await s`INSERT INTO routine_made ("user", routine, date) SELECT ${user}::text, ${r.id}::int, d FROM unnest(${days}::text[]) AS d
        ON CONFLICT DO NOTHING RETURNING date`) as { date: string }[];
      for (const g of got) claimed.push({ r, date: g.date });
    }
    if (claimed.length === 0) return 0;
    const lo = claimed.reduce((a, c) => (c.date < a ? c.date : a), claimed[0].date);
    const hi = claimed.reduce((a, c) => (c.date > a ? c.date : a), claimed[0].date);
    const have = await todos.range(user, lo, hi);
    const blocks = claimed.some((c) => timed(c.r)) ? await nativeEvents.range(user, lo, addDays(hi, 1)) : [];
    let n = 0;
    for (const { r, date } of claimed) {
      const hasTodo = have.some((x) => x.date === date && sameTitle(x.text, r.title));
      if (timed(r) && !blocks.some((e) => e.date === date && sameTitle(e.title, r.title))) {
        if (await nativeEvents.add(user, { date, startMin: r.startMin, endMin: r.endMin, title: r.title, kind: "plan", routine: r.id })) n++;
      }
      if (!hasTodo && (await todos.add(user, { date, text: r.title, routine: r.id }))) n++;
    }
    return n;
  },
};

export const nativeEvents = {
  /** Events touching [from, to): `to` exclusive, like /api/events. A several-day event counts from any of its days. */
  async range(user: string, from: string, to: string): Promise<NativeEventRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, date, end_date, all_day, start_min, end_min, title, kind, outcome, extra_min, routine FROM native_event
      WHERE "user"=${user} AND date < ${to} AND GREATEST(date, end_date) >= ${from} ORDER BY date, start_min, id`) as NativeDb[];
    return rows.map(toNative);
  },
  /** One month (any day of it), for the day panel's event count and list. */
  async month(user: string, ym: string): Promise<NativeEventRow[]> {
    const s = await sql(), [a, b] = bounds(ym);
    const rows = (await s`SELECT id, date, end_date, all_day, start_min, end_min, title, kind, outcome, extra_min, routine FROM native_event
      WHERE "user"=${user} AND date <= ${b} AND GREATEST(date, end_date) >= ${a} ORDER BY date, start_min, id`) as NativeDb[];
    return rows.map(toNative);
  },
  /** Returns null when the per-day hard limit is already reached (a loose abuse guard, like todos). */
  async add(user: string, e: NativeEventCreate): Promise<NativeEventRow | null> {
    const s = await sql();
    const rows = (await s`INSERT INTO native_event ("user", date, end_date, all_day, start_min, end_min, title, kind, routine)
      SELECT ${user}::text, ${e.date}::text, ${e.endDate ?? e.date}::text, ${e.allDay === true}::boolean, ${e.startMin}::int, ${e.endMin}::int, ${encrypt(e.title)}::text, ${e.kind}::text, ${e.routine ?? 0}::int
      FROM native_event WHERE "user"=${user} AND date=${e.date}
      HAVING COUNT(*) < ${NATIVE_EVENT_HARD_LIMIT}::int
      RETURNING id, date, end_date, all_day, start_min, end_min, title, kind, outcome, extra_min, routine`) as NativeDb[];
    return rows[0] ? toNative(rows[0]) : null;
  },
  /** Partial update; null when there is no such event for this user. */
  async update(user: string, p: NativeEventPatch): Promise<NativeEventRow | null> {
    const s = await sql();
    const title = p.title === undefined ? null : encrypt(p.title);
    // moved to another day or time: what was told about the old slot no longer holds
    const moved = p.date !== undefined || p.startMin !== undefined;
    const outcome = p.outcome ?? (moved ? "" : null), extra = p.extraMin ?? (outcome !== null ? 0 : null);
    // a new first day without a last one (a timed event dragged to another day) makes it a one-day event again
    const rows = (await s`UPDATE native_event SET title=COALESCE(${title}::text, title), date=COALESCE(${p.date ?? null}::text, date),
      end_date=COALESCE(${p.endDate ?? p.date ?? null}::text, end_date), all_day=COALESCE(${p.allDay ?? null}::boolean, all_day),
      start_min=COALESCE(${p.startMin ?? null}::int, start_min), end_min=COALESCE(${p.endMin ?? null}::int, end_min),
      kind=COALESCE(${p.kind ?? null}::text, kind), outcome=COALESCE(${outcome}::text, outcome), extra_min=COALESCE(${extra}::int, extra_min)
      WHERE id=${p.id} AND "user"=${user}
      RETURNING id, date, end_date, all_day, start_min, end_min, title, kind, outcome, extra_min, routine`) as NativeDb[];
    return rows[0] ? toNative(rows[0]) : null;
  },
  async remove(user: string, id: number): Promise<boolean> {
    const s = await sql();
    const rows = (await s`DELETE FROM native_event WHERE id=${id} AND "user"=${user} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
  async one(user: string, id: number): Promise<NativeEventRow | null> {
    const s = await sql();
    const rows = (await s`SELECT id, date, end_date, all_day, start_min, end_min, title, kind, outcome, extra_min, routine FROM native_event
      WHERE id=${id} AND "user"=${user}`) as NativeDb[];
    return rows[0] ? toNative(rows[0]) : null;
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

/** The month check's answers. A memo is matched by its fingerprint, so the text itself is never stored here. */
export const moneyNotes = {
  /** Fingerprints the user answered for, per scope ("variable", or "skip:<period start>"). */
  async scopes(user: string, scopes: readonly string[]): Promise<{ fp: string; scope: string }[]> {
    const s = await sql();
    return (await s`SELECT fp, scope FROM money_note WHERE "user"=${user} AND scope = ANY(${[...scopes]}::text[])`) as { fp: string; scope: string }[];
  },
  async add(user: string, key: string, scope: string) {
    const s = await sql();
    await s`INSERT INTO money_note ("user", fp, scope) VALUES (${user}, ${fingerprint(key)}, ${scope}) ON CONFLICT DO NOTHING`;
  },
  fp: (key: string) => fingerprint(key),
};

export type GoalSumRow = { goal: number | null; saving: number; invest: number; recent: number; current: number };
export type GoalSets = { sets: { goals: number[]; current: number }[]; shared: { saving: number; invest: number } };
type MoneyGoalDb = { id: number; name: string; tier: string; target: number; due: string; base_saving: number; base_invest: number; invest_value: number | null; done: number };

export const moneyGoals = {
  async list(user: string): Promise<MoneyGoalRow[]> {
    const s = await sql();
    const rows = (await s`SELECT id, name, tier, target, due, base_saving, base_invest, invest_value, done FROM money_goal WHERE "user"=${user} ORDER BY id`) as MoneyGoalDb[];
    return rows.map((r) => ({
      id: r.id, name: decrypt(r.name), tier: r.tier as GoalTier, target: r.target, due: r.due,
      baseSaving: r.base_saving, baseInvest: r.base_invest, investValue: r.invest_value ?? null, done: !!r.done,
    }));
  },
  async count(user: string): Promise<number> {
    const s = await sql();
    const [r] = (await s`SELECT COUNT(*)::int AS n FROM money_goal WHERE "user"=${user}`) as { n: number }[];
    return Number(r?.n ?? 0);
  },
  async add(user: string, g: GoalInput): Promise<number> {
    const s = await sql();
    const [r] = (await s`INSERT INTO money_goal ("user", name, tier, target, due, base_saving, base_invest, invest_value)
      VALUES (${user}, ${encrypt(g.name)}, ${g.tier}, ${g.target}, ${g.due}, ${g.baseSaving}, ${g.baseInvest}, ${g.investValue}) RETURNING id`) as { id: number }[];
    return r.id;
  },
  async update(user: string, id: number, g: GoalInput) {
    const s = await sql();
    await s`UPDATE money_goal SET name=${encrypt(g.name)}, tier=${g.tier}, target=${g.target}, due=${g.due}, base_saving=${g.baseSaving},
      base_invest=${g.baseInvest}, invest_value=${g.investValue} WHERE "user"=${user} AND id=${id}`;
  },
  /** The investments' value today, typed in by hand (null: count what was put in). */
  async setValue(user: string, id: number, value: number | null) {
    const s = await sql();
    await s`UPDATE money_goal SET invest_value=${value} WHERE "user"=${user} AND id=${id}`;
  },
  async setDone(user: string, id: number, done: boolean) {
    const s = await sql();
    await s`UPDATE money_goal SET done=${done ? 1 : 0} WHERE "user"=${user} AND id=${id}`;
  },
  /** Removing a goal keeps its savings rows; they just stop counting toward it (and still count toward any other goal). */
  async remove(user: string, id: number) {
    const s = await sql();
    await s.transaction([
      s`UPDATE saving SET goal_ids = array_remove(goal_ids, ${id}::int), goal_id = (array_remove(goal_ids, ${id}::int))[1] WHERE "user"=${user} AND ${id}::int = ANY(goal_ids)`,
      s`UPDATE settings SET saving_goal=0 WHERE "user"=${user} AND saving_goal=${id}`,
      s`UPDATE roadmap SET after = array_remove(after, ${-id}::int) WHERE "user"=${user} AND ${-id}::int = ANY(after)`,
      s`UPDATE money_goal SET road_after = array_remove(road_after, ${-id}::int) WHERE "user"=${user} AND ${-id}::int = ANY(road_after)`,
      s`UPDATE goal SET road=0 WHERE "user"=${user} AND road=${-id}`,
      s`DELETE FROM money_goal WHERE "user"=${user} AND id=${id}`,
    ]);
  },
  /** The goal new savings go to unless the user picks another (0 = none). Set when a finished goal is carried on to the next. */
  async defaultGoal(user: string): Promise<number> {
    const s = await sql();
    const rows = (await s`SELECT saving_goal FROM settings WHERE "user"=${user}`) as { saving_goal: number }[];
    return rows[0]?.saving_goal ?? 0;
  },
  async setDefaultGoal(user: string, id: number) {
    const s = await sql();
    await s`INSERT INTO settings ("user", saving_goal) VALUES (${user}, ${id}) ON CONFLICT ("user") DO UPDATE SET saving_goal = EXCLUDED.saving_goal`;
  },
};
import type { GoalInput, GoalTier, MoneyGoalRow } from "./moneyGoals";

type RoadDb = { id: number; title: string; area: string; start: string; end: string; prec: string; after: number[]; done: boolean };
/** A saving goal as the roadmap shows it: from the day it was made to the end of its month, with how far the money is. */
export type RoadSavingRow = { id: number; name: string; created: string; due: string; done: boolean; target: number; baseSaving: number; baseInvest: number; investValue: number | null; saving: number; invest: number; after: number[] };

export const roadmap = {
  async list(user: string): Promise<RoadItem[]> {
    const s = await sql();
    const rows = (await s`SELECT id, title, area, start, "end", prec, after, done FROM roadmap WHERE "user"=${user} ORDER BY start, id`) as RoadDb[];
    return rows.map((r) => ({
      id: r.id, title: decrypt(r.title), area: r.area as Area, start: r.start, end: r.end, prec: r.prec as Precision,
      after: (r.after ?? []).map(Number), done: !!r.done,
    }));
  },
  async count(user: string): Promise<number> {
    const s = await sql();
    const [r] = (await s`SELECT COUNT(*)::int AS n FROM roadmap WHERE "user"=${user}`) as { n: number }[];
    return Number(r?.n ?? 0);
  },
  /** The ids `after` may point at: the user's own roadmap goals (positive) and saving goals (negative). */
  async ownNodes(user: string): Promise<Set<number>> {
    const s = await sql();
    const [a, b] = await Promise.all([
      s`SELECT id FROM roadmap WHERE "user"=${user}`, s`SELECT id FROM money_goal WHERE "user"=${user}`,
    ]) as [{ id: number }[], { id: number }[]];
    return new Set([...a.map((r) => Number(r.id)), ...b.map((r) => -Number(r.id))]);
  },
  async add(user: string, g: RoadInput): Promise<number> {
    const s = await sql();
    const [r] = (await s`INSERT INTO roadmap ("user", title, area, start, "end", prec, after)
      VALUES (${user}, ${encrypt(g.title)}, ${g.area}, ${g.start}, ${g.end}, ${g.prec}, ${g.after}::int[]) RETURNING id`) as { id: number }[];
    return r.id;
  },
  /** False when the goal isn't the user's. */
  async update(user: string, id: number, g: RoadInput): Promise<boolean> {
    const s = await sql();
    const rows = (await s`UPDATE roadmap SET title=${encrypt(g.title)}, area=${g.area}, start=${g.start}, "end"=${g.end}, prec=${g.prec}, after=${g.after}::int[]
      WHERE "user"=${user} AND id=${id} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
  async setDone(user: string, id: number, done: boolean): Promise<boolean> {
    const s = await sql();
    const rows = (await s`UPDATE roadmap SET done=${done} WHERE "user"=${user} AND id=${id} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
  /** Arrows to it go too, and this week's goals that served it stay but stop pointing at it. */
  async remove(user: string, id: number) {
    const s = await sql();
    await s.transaction([
      s`UPDATE roadmap SET after = array_remove(after, ${id}::int) WHERE "user"=${user} AND ${id}::int = ANY(after)`,
      s`UPDATE money_goal SET road_after = array_remove(road_after, ${id}::int) WHERE "user"=${user} AND ${id}::int = ANY(road_after)`,
      s`UPDATE goal SET road=0 WHERE "user"=${user} AND road=${id}`,
      s`DELETE FROM roadmap WHERE "user"=${user} AND id=${id}`,
    ]);
  },
  /**
   * The goals that come after `id` (a roadmap goal, or a saving goal as its negative id): each of `targets` gets an arrow
   * from it (unless already holding as many as it can), every other goal loses one.
   */
  async setNext(user: string, id: number, targets: number[]) {
    const s = await sql();
    const road = targets.filter((x) => x > 0), sav = targets.filter((x) => x < 0).map((x) => -x);
    await s.transaction([
      s`UPDATE roadmap SET after = array_remove(after, ${id}::int) WHERE "user"=${user} AND ${id}::int = ANY(after) AND NOT (id = ANY(${road}::int[]))`,
      s`UPDATE money_goal SET road_after = array_remove(road_after, ${id}::int) WHERE "user"=${user} AND ${id}::int = ANY(road_after) AND NOT (id = ANY(${sav}::int[]))`,
      s`UPDATE roadmap SET after = array_append(after, ${id}::int) WHERE "user"=${user} AND id = ANY(${road}::int[]) AND NOT (${id}::int = ANY(after)) AND cardinality(after) < ${MAX_AFTER}`,
      s`UPDATE money_goal SET road_after = array_append(road_after, ${id}::int) WHERE "user"=${user} AND id = ANY(${sav}::int[]) AND NOT (${id}::int = ANY(road_after)) AND cardinality(road_after) < ${MAX_AFTER}`,
    ]);
  },
  /** What a saving goal comes after on the roadmap. False when the goal isn't the user's. */
  async setSavingAfter(user: string, id: number, after: number[]): Promise<boolean> {
    const s = await sql();
    const rows = (await s`UPDATE money_goal SET road_after=${after}::int[] WHERE "user"=${user} AND id=${id} RETURNING id`) as { id: number }[];
    return rows.length > 0;
  },
  /** Saving goals with a date, and the money linked to each (amounts only). */
  async savings(user: string): Promise<RoadSavingRow[]> {
    const s = await sql();
    const [goals, sums] = await Promise.all([
      s`SELECT id, name, due, done, target, base_saving, base_invest, invest_value, road_after, to_char(created_at, 'YYYY-MM-DD') AS created FROM money_goal WHERE "user"=${user} AND due <> '' ORDER BY id`,
      s`SELECT g AS goal_id, COALESCE(SUM(amount) FILTER (WHERE kind = 'saving'), 0)::float8 AS saving, COALESCE(SUM(amount) FILTER (WHERE kind = 'invest'), 0)::float8 AS invest
        FROM saving, unnest(goal_ids) AS g WHERE "user"=${user} GROUP BY g`,
    ]) as [(MoneyGoalDb & { created: string; road_after: number[] | null })[], { goal_id: number; saving: number; invest: number }[]];
    return goals.map((g) => {
      const m = sums.find((r) => Number(r.goal_id) === g.id);
      return {
        id: g.id, name: decrypt(g.name), created: g.created, due: g.due, done: !!g.done, target: g.target,
        baseSaving: g.base_saving, baseInvest: g.base_invest, investValue: g.invest_value ?? null,
        saving: Number(m?.saving ?? 0), invest: Number(m?.invest ?? 0), after: (g.road_after ?? []).map(Number),
      };
    });
  },
};
