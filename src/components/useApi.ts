"use client";
import { useCallback, useEffect, useReducer, useState } from "react";
import { signIn } from "next-auth/react";
import { createFreshSet } from "@/lib/freshSet";
import { planInvalidation } from "@/lib/invalidatePlan";
import { clearPersisted, readPersisted, removePersisted, writePersisted, type Store } from "@/lib/persistedCache";

// Stale-while-revalidate: show the last response for a URL instantly, refresh it in the background.
const cache = new Map<string, unknown>();
// When each URL last got a fresh answer from the server in this session (an answer kept from the last launch has none).
const stamps = new Map<string, number>();

/** The latest fresh answer among URLs starting with `prefix`, in ms since epoch; null when none came in yet. */
export function loadedAt(prefix: string): number | null {
  let at: number | null = null;
  for (const [k, v] of stamps) if (k.startsWith(prefix) && (at === null || v > at)) at = v;
  return at;
}

/** localStorage, when the browser allows it (private modes and blocked storage throw). */
const disk = (): Store | null => { try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; } };

/** Sign-out and account switches: nothing of this account may be shown to the next one. */
export function clearPersistedCache() {
  cache.clear();
  const s = disk(); if (s) try { clearPersisted(s); } catch { /* storage blocked: nothing kept */ }
}

/**
 * URLs we dropped from `cache` after their data changed. The API sends `max-age`, so the browser's HTTP cache would still replay the
 * old body on the next plain fetch: the next load/prefetch of these goes out with cache:"reload", then the mark is used up.
 * Only URLs this session actually cached can be marked (a prefix alone can't be expanded into URLs); that covers every URL whose
 * response could have been replayed, since the HTTP cache entries come from our own fetches. Bounded, see createFreshSet.
 */
const stale = createFreshSet(200);

/** Drop cached responses whose URL starts with `prefix` (e.g. after the data behind them changed). */
export function forget(prefix: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) { cache.delete(k); stale.mark(k); dropDisk(k); }
}

function dropDisk(url: string) { const s = disk(); if (s) try { removePersisted(s, url); } catch { /* ignore */ } }

// Mounted useApi hooks, so invalidate() can refresh what is on screen instead of only dropping the cache.
const live = new Set<{ url: string; reload: () => void; bump: () => void }>();

/**
 * The data behind `prefix` changed elsewhere: refetch what is mounted (stale data stays until it lands) and forget the rest.
 * Each URL is fetched once however many hooks watch it (a finished load re-renders all of them, see `load`).
 * `skip`: URLs the caller just refreshed itself, left untouched.
 */
export function invalidate(prefix: string, skip: readonly string[] = []) {
  const { reload, drop } = planInvalidation(prefix, [...live].map((l) => l.url), cache.keys(), skip);
  for (const u of reload) [...live].find((l) => l.url === u)?.reload();
  for (const k of drop) { cache.delete(k); stale.mark(k); dropDisk(k); }
}

/** Warm the cache (e.g. next month) so navigating there renders without waiting for Google. */
export function prefetch(url: string) {
  if (cache.has(url)) return;
  fetch(url, stale.take(url) ? { cache: "reload" } : undefined).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) cache.set(url, j); }).catch(() => {});
}

export function useApi<T>(url: string | null) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [failed, setFailed] = useState<string | null>(null);

  // `fresh` is for reloads after a change: the API sends `max-age`, so without it the browser would replay the old response.
  const load = useCallback(async (u: string, fresh = false) => {
    try {
      const bypass = stale.take(u) || fresh; // take() always runs: a load uses the mark up
      const r = await fetch(u, bypass ? { cache: "reload" } : undefined);
      if (r.status === 401) { clearPersistedCache(); signIn("google"); return; }
      const j = await r.json();
      if (r.ok) {
        cache.set(u, j); stamps.set(u, Date.now()); setFailed(null);
        const s = disk(); if (s) try { writePersisted(s, u, j, Date.now()); } catch { /* storage blocked */ } // the next launch starts from this answer
      } else setFailed(u);
    } catch { setFailed(u); }
    bump();
    for (const l of live) if (l.url === u) l.bump(); // other hooks on the same URL read the cache too: they must re-render
  }, []);

  useEffect(() => {
    if (!url) return;
    // after hydration (the server render had no data): show the answer kept from the last launch while the fresh one loads
    if (!cache.has(url)) {
      const s = disk(), kept = s ? (() => { try { return readPersisted(s, url, Date.now()); } catch { return undefined; } })() : undefined;
      if (kept !== undefined) { cache.set(url, kept); bump(); }
    }
    load(url);
  }, [url, load]);
  useEffect(() => {
    if (!url) return;
    const entry = { url, reload: () => { void load(url, true); }, bump };
    live.add(entry);
    return () => { live.delete(entry); };
  }, [url, load]);

  return {
    data: url ? ((cache.get(url) as T | undefined) ?? null) : null,
    error: !!url && failed === url,
    reload: useCallback(() => (url ? load(url, true) : Promise.resolve()), [url, load]),
  };
}
