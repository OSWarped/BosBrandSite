/**
 * Lightweight, dependency-free spam protection for Phase 1 traffic levels.
 *
 * 1. Honeypot: a visually hidden field people never see or fill in. Filled
 *    in = a bot, which gets a fake success and is discarded.
 * 2. Minimum fill time: the browser records when the form appeared. A
 *    submission faster than that gets a visible "please send again" message,
 *    never a silent drop, because browser autofill can make real people fast.
 *    No timestamp (JavaScript turned off) is allowed through: real people
 *    must never lose a message while being told it was sent.
 * 3. Rate limit: a per-IP sliding window, kept in memory.
 *
 * Note: the in-memory limiter is per server instance. That's fine for a local
 * business site; if spam grows, move to a shared store (e.g. Upstash Redis)
 * or a platform firewall rule, or add a challenge such as Cloudflare Turnstile.
 */

export const HONEYPOT_FIELD = "website";
export const STARTED_AT_FIELD = "started_at";
export const MIN_FILL_MS = 3000;

export type SpamVerdict = { ok: true } | { ok: false; reason: "honeypot" | "too-fast" };

export function checkSubmission(formData: FormData, now: number = Date.now()): SpamVerdict {
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") return { ok: false, reason: "honeypot" };

  // Missing or unreadable timestamp: JavaScript is off. Let it through (honeypot and rate limit still apply).
  const startedAt = Number(formData.get(STARTED_AT_FIELD));
  if (!Number.isFinite(startedAt) || startedAt <= 0) return { ok: true };

  if (now - startedAt < MIN_FILL_MS) return { ok: false, reason: "too-fast" };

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
