/**
 * Lightweight, dependency-free spam protection for Phase 1 traffic levels.
 *
 * 1. Honeypot: a visually hidden field people never see or fill in.
 * 2. Minimum fill time: the browser records when the form appeared; very
 *    fast submissions (or ones with no timestamp, i.e. scripts that skip
 *    JavaScript) are treated as automated.
 * 3. Rate limit: a per-IP sliding window, kept in memory.
 *
 * Note: the in-memory limiter is per server instance. That's fine for a local
 * business site; if spam grows, move to a shared store (e.g. Upstash Redis)
 * or a platform firewall rule, or add a challenge such as Cloudflare Turnstile.
 */

export const HONEYPOT_FIELD = "website";
export const STARTED_AT_FIELD = "started_at";
export const MIN_FILL_MS = 3000;
/** Ignore timestamps older than a day (stale tabs are fine; absurd values aren't). */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type SpamVerdict = { ok: true } | { ok: false; reason: "honeypot" | "too-fast" | "no-timestamp" };

export function checkSubmission(formData: FormData, now: number = Date.now()): SpamVerdict {
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") return { ok: false, reason: "honeypot" };

  const startedAt = Number(formData.get(STARTED_AT_FIELD));
  if (!Number.isFinite(startedAt) || startedAt <= 0) return { ok: false, reason: "no-timestamp" };

  const elapsed = now - startedAt;
  if (elapsed < MIN_FILL_MS || elapsed > MAX_AGE_MS) return { ok: false, reason: "too-fast" };

  return { ok: true };
}

// ---------------------------------------------------------------------------

type Window = { hits: number[] };

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const buckets = new Map<string, Window>();

  return {
    /** Records a hit and returns whether it is allowed. */
    hit(key: string, now: number = Date.now()): boolean {
      const bucket = buckets.get(key) ?? { hits: [] };
      bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
      if (bucket.hits.length >= limit) {
        buckets.set(key, bucket);
        return false;
      }
      bucket.hits.push(now);
      buckets.set(key, bucket);
      // Opportunistic cleanup so the map can't grow without bound.
      if (buckets.size > 5000) {
        for (const [k, b] of buckets) if (b.hits.every((t) => now - t >= windowMs)) buckets.delete(k);
      }
      return true;
    },
  };
}
