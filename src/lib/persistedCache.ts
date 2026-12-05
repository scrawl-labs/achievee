// The last answer for a few slow URLs (Google-backed: the month and the events), kept in the browser across app launches so
// the home screen shows the last known schedule at once and refreshes it in the background. Only these URLs are kept, only
// for a week, at most MAX_ENTRIES of them, and everything is wiped on sign-out and on the signed-out landing page.

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = "ac:swr:v1:";
const MAX_AGE_MS = 7 * 864e5;
const MAX_ENTRIES = 40;

/** Kept across launches: the Google-backed reads the first screen waits on. */
export const isPersisted = (url: string) => /^\/api\/(events|month)\?/.test(url);

type Entry = { t: number; d: unknown };

function keys(store: Store): string[] {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith(PREFIX)) out.push(k); }
  return out;
}
function parse(raw: string | null): Entry | null {
  if (!raw) return null;
  try { const e = JSON.parse(raw) as Entry; return typeof e?.t === "number" ? e : null; } catch { return null; }
}

/** The kept answer for `url`, or undefined when there is none or it is older than a week. */
export function readPersisted(store: Store, url: string, now: number): unknown {
  if (!isPersisted(url)) return undefined;
  const e = parse(store.getItem(PREFIX + url));
  if (!e) return undefined;
  if (now - e.t > MAX_AGE_MS) { store.removeItem(PREFIX + url); return undefined; }
  return e.d;
}

/** Keep `data` for `url`; drops the oldest entries past the cap. A full or blocked storage is not an error. */
export function writePersisted(store: Store, url: string, data: unknown, now: number) {
  if (!isPersisted(url)) return;
  try { store.setItem(PREFIX + url, JSON.stringify({ t: now, d: data } satisfies Entry)); } catch { return; }
  const all = keys(store);
  if (all.length <= MAX_ENTRIES) return;
  all.map((k) => ({ k, t: parse(store.getItem(k))?.t ?? 0 })).sort((a, b) => a.t - b.t)
    .slice(0, all.length - MAX_ENTRIES).forEach(({ k }) => store.removeItem(k));
}

export function removePersisted(store: Store, url: string) { store.removeItem(PREFIX + url); }

/** Wipe every kept answer (sign-out, another account, the landing page). */
export function clearPersisted(store: Store) { for (const k of keys(store)) store.removeItem(k); }
