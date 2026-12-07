import { addDays, dow, isYmd } from "./dates";
import { CATEGORIES, type Category } from "./i18n";
import { INTAKE_MAX, type IntakeKind, isIntakeKind } from "./intake";
import { MIN_EVENT_MINUTES } from "./nativeEvents";
import { TODO_TEXT_MAX } from "./todosUi";
import { WORKOUT_KINDS, type WorkoutKind } from "./workout";

/**
 * Quick add: one sentence typed in chat ("점심 김치찌개 9000원, 헬스 1시간") turns into records.
 * Claude reads the sentence into QUICK_SCHEMA; everything it returns is checked here again before it is shown,
 * and saving goes through the same endpoints (and their checks) as the regular forms. Pure: no React, no I/O.
 */

export const QUICK_TEXT_MAX = 500;
export const QUICK_ITEMS_MAX = 10;

export type QuickItem =
  | { type: "todo"; date: string; text: string }
  | { type: "expense"; date: string; text: string; amount: number; category: Category; need: boolean }
  | { type: "income"; date: string; text: string; amount: number }
  | { type: "workout"; date: string; text: string; kind: WorkoutKind; minutes: number }
  | { type: "event"; date: string; text: string; startMin: number; endMin: number }
  | { type: "intake"; date: string; kind: IntakeKind; amount: number };
export type QuickType = QuickItem["type"];
export const QUICK_TYPES: readonly QuickType[] = ["todo", "expense", "income", "workout", "event", "intake"];

/** One flat row per record, every field present (null when it does not apply): the form strict structured outputs require. */
const nullable = (type: "string" | "integer" | "boolean") => ({ type: [type, "null"] });
export const QUICK_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: [...QUICK_TYPES] },
          date: { type: "string", description: "YYYY-MM-DD" },
          text: { type: "string" },
          amount: nullable("integer"),
          category: nullable("string"),
          need: nullable("boolean"),
          kind: nullable("string"),
          minutes: nullable("integer"),
          start: { ...nullable("string"), description: "HH:MM, 24-hour" },
          end: { ...nullable("string"), description: "HH:MM, 24-hour" },
        },
        required: ["type", "date", "text", "amount", "category", "need", "kind", "minutes", "start", "end"],
        additionalProperties: false,
      },
    },
    note: { type: "string" },
  },
  required: ["items", "note"],
  additionalProperties: false,
} as const;

/** Fixed instructions (kept byte-for-byte the same on every call); the day and the sentence go in the user turn. */
export const QUICK_SYSTEM = `You turn one short note from a personal tracker app into records. The note may hold several records; return one item per record, in the order written. Never invent records the note does not state.

Types:
- expense: money spent. amount = whole number in the user's currency, as written ("9천원" = 9000, "1.2만" = 12000, "$12" = 12). category = one of ${CATEGORIES.join(", ")} (food = meals, groceries, delivery; cafe = coffee, drinks, desserts; transport = taxi, bus, subway, fuel; shopping = goods, clothes; culture = movies, books, games, hobbies; fixed = rent, subscriptions, bills, phone; other = anything else). need = false only when the user calls it unneeded, impulsive or regretted; otherwise true. text = what it was, short (e.g. "점심 김치찌개").
- income: money received (salary, allowance, refund, side job). amount as above. text = source.
- workout: exercise done. kind = one of ${WORKOUT_KINDS.join(", ")} (run = running, jogging; walk = walking; gym = weights, fitness, pilates, crossfit; yoga; bike = cycling, spinning; swim; hike = hiking, climbing; other = anything else). minutes = duration in minutes; if none is given, use a typical session length for that exercise. text = details worth keeping (distance, place) or "".
- event: something at a set time (appointment, meeting, class, reservation). start and end as HH:MM, 24-hour; "3시"/"3pm" in the afternoon sense unless the context says morning. If no end is given, end = start + 1 hour. text = title.
- todo: anything to do without a set time ("~하기", "~해야 함", reminders). text = the task, short.
- intake: water drunk or protein eaten; it is added to that day's total. kind = water (amount in ml: "2L" = 2000, "500ml" = 500, a cup or glass = 250) or protein (amount in grams; add listed parts up: "12+30+20+10" = 72). At most one item per kind for a day. text = "".

Dates: today's date and weekday are given with the note. Resolve 오늘/어제/내일/모레/그저께, weekdays ("금요일" = the coming one, or today if today is that day; "지난 금요일" = the past one) and month-day forms to YYYY-MM-DD. With no date: past spending, income, workouts and intake are today; todos and events are today unless the wording points to the future.

Unused fields are null. Keep the user's language in text. note: one short sentence in the user's language, only when something could not be recorded or was guessed in a way the user should check (e.g. "운동 시간이 없어서 30분으로 넣었어요"); otherwise "".`;

/** The user turn: the day first so "내일", "금요일" resolve, then the note itself. */
export function quickPrompt(text: string, today: string): string {
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow(today)];
  return `Today: ${today} (${wd})\nNote: ${text}`;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const posInt = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max ? v : null);
/** "HH:MM" → minutes after midnight; "24:00" is allowed as an end. */
export function hhmm(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (mi > 59 || h > 24 || (h === 24 && mi > 0)) return null;
  return h * 60 + mi;
}

/** Dates further than this from today are almost surely a misread, not a record. */
const DATE_REACH = 400;
const nearDate = (d: unknown, today: string): d is string => isYmd(d) && d >= addDays(today, -DATE_REACH) && d <= addDays(today, DATE_REACH);

/** One returned row → a record the save endpoints will accept, or null (the row is dropped). */
export function toItem(r: unknown, today: string): QuickItem | null {
  if (!isRec(r) || !nearDate(r.date, today)) return null;
  const date = r.date, text = clip(r.text, 100);
  switch (r.type) {
    case "todo": {
      const t = clip(r.text, TODO_TEXT_MAX);
      return t ? { type: "todo", date, text: t } : null;
    }
    case "expense": {
      const amount = posInt(r.amount, 1_000_000_000);
      if (amount === null) return null;
      const category = (CATEGORIES as readonly unknown[]).includes(r.category) ? (r.category as Category) : "other";
      return { type: "expense", date, text, amount, category, need: r.need !== false };
    }
    case "income": {
      const amount = posInt(r.amount, 1_000_000_000);
      return amount === null ? null : { type: "income", date, text, amount };
    }
    case "workout": {
      const minutes = posInt(r.minutes, 1000);
      if (minutes === null) return null;
      const kind = (WORKOUT_KINDS as readonly unknown[]).includes(r.kind) ? (r.kind as WorkoutKind) : "other";
      return { type: "workout", date, text: clip(r.text, 200), kind, minutes };
    }
    case "event": {
      const start = hhmm(r.start);
      if (start === null || !text || start > 1440 - MIN_EVENT_MINUTES) return null;
      const end0 = hhmm(r.end);
      const end = end0 !== null && end0 - start >= MIN_EVENT_MINUTES ? end0 : Math.min(start + 60, 1440);
      return { type: "event", date, text, startMin: start, endMin: end };
    }
    case "intake": {
      if (!isIntakeKind(r.kind)) return null;
      const amount = posInt(r.amount, INTAKE_MAX[r.kind]);
      return amount === null ? null : { type: "intake", date, kind: r.kind, amount };
    }
    default: return null;
  }
}

export type QuickResult = { items: QuickItem[]; note: string };

/** The model's whole answer → the records worth showing (bad rows dropped, at most QUICK_ITEMS_MAX). */
export function toResult(raw: unknown, today: string): QuickResult {
  if (!isRec(raw)) return { items: [], note: "" };
  const rows = Array.isArray(raw.items) ? raw.items : [];
  const items = rows.map((r) => toItem(r, today)).filter((x): x is QuickItem => x !== null).slice(0, QUICK_ITEMS_MAX);
  return { items, note: clip(raw.note, 200) };
}

const LIST_URL: Record<QuickType, string> = { todo: "/api/todos", expense: "/api/expenses", income: "/api/income", workout: "/api/workouts", event: "/api/native-events", intake: "/api/intake" };

/** Where a record is saved: the same endpoint and body as the regular form for that kind. */
export function saveRequest(it: QuickItem): { url: string; body: Record<string, unknown> } {
  switch (it.type) {
    case "todo": return { url: LIST_URL.todo, body: { date: it.date, text: it.text } };
    case "expense": return { url: LIST_URL.expense, body: { date: it.date, category: it.category, memo: it.text, amount: it.amount, need: it.need } };
    case "income": return { url: LIST_URL.income, body: { date: it.date, memo: it.text, amount: it.amount } };
    case "workout": return { url: LIST_URL.workout, body: { date: it.date, kind: it.kind, minutes: it.minutes, memo: it.text } };
    case "event": return { url: LIST_URL.event, body: { date: it.date, startMin: it.startMin, endMin: it.endMin, title: it.text, kind: "appointment" } };
    case "intake": return { url: LIST_URL.intake, body: { date: it.date, kind: it.kind, delta: it.amount } };
  }
}

/**
 * Taking a just-saved record back ("Undo"). Records with an id: the DELETE their regular list uses.
 * Intake is a day total with no row of its own, so the same amount is taken off again.
 * The id comes from the save response; null when the save gave none (then only intake can be undone).
 */
export function undoRequest(it: QuickItem, id: number | null): { url: string; method: "DELETE" | "POST"; body?: Record<string, unknown> } | null {
  if (it.type === "intake") return { url: LIST_URL.intake, method: "POST", body: { date: it.date, kind: it.kind, delta: -it.amount } };
  return id === null ? null : { url: `${LIST_URL[it.type]}?id=${id}`, method: "DELETE" };
}
