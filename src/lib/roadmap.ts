/**
 * The roadmap: goals laid out on a timeline, from ten years out down to this quarter, in five areas of life. A goal
 * spans a stretch (start..end) or marks one moment (no end); it can come after other goals (arrows), and this week's
 * goals can say which roadmap goal they serve. Saving goals show up in the money lane on their own. Pure.
 */
export const AREAS = ["work", "health", "money", "people", "me"] as const;
export type Area = (typeof AREAS)[number];
export const isArea = (v: unknown): v is Area => (AREAS as readonly unknown[]).includes(v);

/** How exact the dates are: "around 2030", "June 2030", "14 June 2030". */
export const PRECISIONS = ["year", "month", "day"] as const;
export type Precision = (typeof PRECISIONS)[number];

/**
 * A node id on the timeline: a roadmap goal's own id (> 0), or a saving goal's id made negative (< 0), so both can be
 * linked with arrows and picked from this week's goals without a second column.
 */
export type NodeId = number;
export type RoadInput = { title: string; area: Area; start: string; end: string; prec: Precision; after: NodeId[] };
export type RoadItem = RoadInput & { id: number; done: boolean };

export const MAX_ITEMS = 200;
export const MAX_AFTER = 12;
export const TITLE_MAX = 60;
const NODE_MAX = 2147483647;
const YMD = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const isYmd = (v: unknown): v is string => typeof v === "string" && YMD.test(v) && Number(v.slice(0, 4)) >= 1970 && Number(v.slice(0, 4)) <= 2200;
const isNode = (v: unknown): v is NodeId => Number.isInteger(v) && v !== 0 && Math.abs(v as number) <= NODE_MAX;

/** A roadmap goal from a request body, or null when anything is off. `self` (when editing) can't come after itself. */
export function parseRoad(b: Record<string, unknown>, self?: number): RoadInput | null {
  const title = typeof b.title === "string" ? b.title.trim().slice(0, TITLE_MAX) : "";
  const prec = (PRECISIONS as readonly unknown[]).includes(b.prec) ? (b.prec as Precision) : null;
  const end = b.end === undefined || b.end === null ? "" : b.end;
  const after = Array.isArray(b.after) ? b.after : b.after === undefined ? [] : null;
  if (!title || !isArea(b.area) || !isYmd(b.start) || (end !== "" && !isYmd(end)) || !prec || !after) return null;
  if (end !== "" && (end as string) < (b.start as string)) return null;
  if (after.length > MAX_AFTER || !after.every(isNode)) return null;
  const ids = [...new Set(after as NodeId[])].filter((n) => n !== self);
  return { title, area: b.area, start: b.start as string, end: end as string, prec, after: ids };
}

// ---------------------------------------------------------------- time

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** A date as a point on a continuous year axis: 2027-01-01 → 2027, 2027-07-02 → about 2027.5. */
export function yearT(ymd: string): number {
  const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(5, 7)), d = Number(ymd.slice(8, 10));
  const days = Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1);
  return y + days / 864e5 / (leap(y) ? 366 : 365);
}
const ymdOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export const SPANS = ["10y", "5y", "year", "quarter"] as const;
export type Span = (typeof SPANS)[number];
/** A tick on the axis: `major` ones (a year, a month) get a label that stands out; minor ones (a week) a quiet one. */
export type Tick = { t: number; kind: "year" | "half" | "month" | "week"; y: number; m: number; d: number; major: boolean };
export type Window = { span: Span; from: number; to: number; ticks: Tick[]; week?: [number, number] };

/** Monday of the week `ymd` is in. */
function mondayOf(ymd: string) {
  const t = Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * 864e5).toISOString().slice(0, 10);
}
const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** What the axis shows for a span seen from `today`: ten or five years from this January, this year, or this quarter. */
export function windowOf(span: Span, today: string): Window {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  if (span === "10y" || span === "5y") {
    const n = span === "10y" ? 10 : 5, ticks: Tick[] = [];
    for (let i = 0; i < n; i++) {
      ticks.push({ t: y + i, kind: "year", y: y + i, m: 1, d: 1, major: true });
      if (span === "5y") ticks.push({ t: yearT(ymdOf(y + i, 7, 1)), kind: "half", y: y + i, m: 7, d: 1, major: false });
    }
    return { span, from: y, to: y + n, ticks };
  }
  if (span === "year") {
    const ticks = Array.from({ length: 12 }, (_, i): Tick => ({ t: yearT(ymdOf(y, i + 1, 1)), kind: "month", y, m: i + 1, d: 1, major: true }));
    return { span, from: y, to: y + 1, ticks };
  }
  const q0 = Math.floor((m - 1) / 3) * 3 + 1, start = ymdOf(y, q0, 1), end = q0 === 10 ? ymdOf(y + 1, 1, 1) : ymdOf(y, q0 + 3, 1);
  const ticks: Tick[] = [];
  for (let k = 0; k < 3; k++) ticks.push({ t: yearT(ymdOf(y, q0 + k, 1)), kind: "month", y, m: q0 + k, d: 1, major: true });
  // each Monday, except where it would sit right on a month's own tick
  for (let d = mondayOf(start); d < end; d = plusDays(d, 7)) {
    if (d < start || Number(d.slice(8, 10)) < 6) continue;
    ticks.push({ t: yearT(d), kind: "week", y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)), major: false });
  }
  ticks.sort((a, b) => a.t - b.t);
  const mon = mondayOf(today);
  return { span, from: yearT(start), to: end === `${y + 1}-01-01` ? y + 1 : yearT(end), ticks, week: [yearT(mon), yearT(plusDays(mon, 7))] };
}

// ---------------------------------------------------------------- layout

/** `share`: how far along, 0..1 (a saving goal's money, or 1 once done); null when there is nothing to measure. */
export type Node = { id: NodeId; area: Area; title: string; start: number; end: number | null; after: NodeId[]; share: number | null; done: boolean };

/** The end of a goal on the axis: a moment is a point; a stretch ends on the last day it covers. */
export const nodeOf = (r: RoadItem): Node => ({
  id: r.id, area: r.area, title: r.title, after: r.after, done: r.done, share: r.done ? 1 : null,
  start: yearT(r.start), end: r.end ? yearT(plusDays(r.end, 1)) : null,
});

/**
 * Rows within each area so nothing overlaps: a goal takes the first row where everything before it (its bar, or its
 * label when that runs past the bar) has ended. `x` maps axis time to pixels; `labelW` is the pixels a title needs.
 * Returns each node's row and each area's row count (at least one, so an empty area still has a lane).
 */
export function pack(nodes: readonly Node[], x: (t: number) => number, labelW: (n: Node) => number, gap = 14) {
  const row = new Map<NodeId, number>(), rows = new Map<Area, number>(AREAS.map((a) => [a, 1]));
  for (const a of AREAS) {
    const ends: number[] = [];
    const mine = nodes.filter((n) => n.area === a).sort((p, q) => p.start - q.start || p.id - q.id);
    for (const n of mine) {
      const x0 = x(n.start), x1 = Math.max(n.end === null ? x0 + 8 : x(n.end), x0 + labelW(n));
      let r = ends.findIndex((e) => e + gap <= x0);
      if (r < 0) { r = ends.length; ends.push(x1); } else ends[r] = x1;
      row.set(n.id, r);
    }
    rows.set(a, Math.max(1, ends.length));
  }
  return { row, rows };
}

/** Everything that leads to `id` (through "after" links) and everything it leads to. */
export function chainOf(nodes: readonly Node[], id: NodeId) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const up = new Set<NodeId>(), down = new Set<NodeId>();
  const climb = (k: NodeId) => { for (const a of byId.get(k)?.after ?? []) if (byId.has(a) && !up.has(a) && a !== id) { up.add(a); climb(a); } };
  const next = new Map<NodeId, NodeId[]>();
  for (const n of nodes) for (const a of n.after) next.set(a, [...(next.get(a) ?? []), n.id]);
  const fall = (k: NodeId) => { for (const c of next.get(k) ?? []) if (!down.has(c) && c !== id) { down.add(c); fall(c); } };
  climb(id); fall(id);
  return { up, down };
}

/** Whether the arrow from `a` to `b` lies on a path through the chosen goal. */
export const onChain = (c: { up: Set<NodeId>; down: Set<NodeId> }, sel: NodeId, a: NodeId, b: NodeId) =>
  ((c.up.has(a) || a === sel) && (c.up.has(b) || b === sel)) || ((c.down.has(a) || a === sel) && c.down.has(b));

/** Would linking `after` → `id` make a loop (id already leads to `after`)? */
export function makesLoop(nodes: readonly Node[], id: NodeId, after: NodeId) {
  if (after === id) return true;
  return chainOf(nodes, id).down.has(after);
}

// ---------------------------------------------------------------- the form

/** What a date input shows for a stored date at a precision: "2030", "2030-06", "2030-06-14". */
export const inputVal = (prec: Precision, ymd: string) => (prec === "year" ? ymd.slice(0, 4) : prec === "month" ? ymd.slice(0, 7) : ymd);

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/**
 * The stored date for what was typed at a precision. A stretch covers whole years or months (start on the first day,
 * end on the last); a single moment sits mid-way ("around 2030" is July, "June 2030" the 15th).
 */
export function edgeDate(prec: Precision, v: string, edge: "start" | "end" | "moment"): string {
  if (prec === "day") return v;
  const y = Number(v.slice(0, 4));
  if (prec === "year") return edge === "start" ? `${y}-01-01` : edge === "end" ? `${y}-12-31` : `${y}-07-01`;
  const m = Number(v.slice(5, 7)), mm = String(m).padStart(2, "0");
  return edge === "start" ? `${y}-${mm}-01` : edge === "end" ? `${y}-${mm}-${lastDay(y, m)}` : `${y}-${mm}-15`;
}

// ---------------------------------------------------------------- what a view shows

/**
 * The goals a view shows, and its arrows. Ten and five years keep to the big picture: this year's short goals (under
 * six months on ten years, under three on five) are left to the year and quarter views. An arrow through a goal that
 * isn't shown joins what's on either side of it, so a chain still reads as one line.
 */
export function visible(nodes: readonly Node[], win: Window, today: string) {
  const y = Number(today.slice(0, 4)), small = win.span === "10y" ? 0.5 : win.span === "5y" ? 0.25 : 0;
  const hidden = (n: Node) => small > 0 && n.id > 0 && n.start >= y && (n.end ?? n.start) <= y + 1 && (n.end === null || n.end - n.start < small);
  const shown = nodes.filter((n) => (n.end === null ? n.start >= win.from && n.start < win.to : n.end > win.from && n.start < win.to) && !hidden(n));
  const on = new Set(shown.map((n) => n.id)), byId = new Map(nodes.map((n) => [n.id, n]));
  const links: [NodeId, NodeId][] = [];
  for (const b of shown) {
    const seen = new Set<NodeId>(), from = new Set<NodeId>();
    const walk = (ids: NodeId[]) => {
      for (const a of ids) {
        if (seen.has(a) || a === b.id) continue;
        seen.add(a);
        if (on.has(a)) from.add(a);
        else if (byId.has(a)) walk(byId.get(a)!.after);
      }
    };
    walk(b.after);
    for (const a of from) links.push([a, b.id]);
  }
  return { shown, links };
}

/** The view to switch to so a goal can be seen: the current one if it already shows it, else the nearest wider one. */
export function spanShowing(nodes: readonly Node[], id: NodeId, span: Span, today: string): Span {
  const order: Span[] = ["quarter", "year", "5y", "10y"];
  const seen = (s: Span) => visible(nodes, windowOf(s, today), today).shown.some((n) => n.id === id);
  if (seen(span)) return span;
  const wider = order.slice(order.indexOf(span) + 1), narrower = order.slice(0, order.indexOf(span)).reverse();
  return [...wider, ...narrower].find(seen) ?? span;
}
