import "server-only";
import { after } from "next/server";
import { getEnv } from "@/config/env";

/**
 * Refreshing public pages after an admin save.
 *
 * After an invalidation, Next.js serves a prerendered page's old copy once
 * more while it rebuilds it in the background. Visiting the affected pages
 * after the save makes that happen at once, so visitors don't get the old
 * version (if nobody visited for an hour, the first visitor would).
 *
 * The race this prevents: a rebuild that started before a save, and
 * finishes after it, stores a page made from the older data, and Next.js
 * then treats it as fresh (for up to an hour, or until the next save). So
 * every save first waits for the rebuilds already queued or running to
 * finish, and only then marks the cached data stale; rebuilds run one at a
 * time, in order. The last save always wins. This relies on one server
 * process, as on blake-web.
 */

/** A save waits at most this long for earlier rebuilds (then goes ahead anyway). */
const SETTLE_MS = 10_000;
/** If a queued rebuild is never started (its after() didn't run), the queue moves on after this. */
const START_TIMEOUT_MS = 15_000;

export type RebuildQueue = {
  /** Resolves when every rebuild queued so far has finished, or after `maxMs`. */
  settle: (maxMs?: number) => Promise<void>;
  /** Takes a place in the queue now; the rebuild runs once the returned function is called and the earlier ones are done. */
  reserve: (job: () => Promise<void>) => () => Promise<void>;
};

export function createRebuildQueue(): RebuildQueue {
  let tail: Promise<void> = Promise.resolve();
  return {
    async settle(maxMs = SETTLE_MS) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, maxMs)));
      await Promise.race([tail, timeout]);
      clearTimeout(timer);
    },
    reserve(job) {
      let start!: () => void;
      const started = new Promise<void>((resolve) => {
        start = resolve;
        setTimeout(resolve, START_TIMEOUT_MS).unref?.();
      });
      const run = tail.then(() => started).then(job);
      tail = run.catch(() => undefined);
      return () => {
        start();
        return run.catch(() => undefined);
      };
    },
  };
}

// One queue for the whole site: product, recipe, market and delivery pages overlap (the home page, the sitemap).
const queue = createRebuildQueue();

/** Visits the paths on this same server until each has a fresh copy stored. */
export async function visitPages(host: string | null, paths: string[]): Promise<void> {
  // Only ever this site: the configured address, or this machine.
  const { siteUrl } = getEnv();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  if (!host || (host !== siteUrl.host && !local.test(host))) return;
  const origin = `${siteUrl.protocol}//${host}`;
  const visit = async (path: string) => {
    // The first visit may get the old copy (no cache header) and start the
    // rebuild; a HIT or MISS means a fresh copy is stored.
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await fetch(new URL(path, origin), { cache: "no-store", signal: AbortSignal.timeout(5000) });
      await response.arrayBuffer();
      if (["HIT", "MISS"].includes(response.headers.get("x-nextjs-cache") ?? "")) return;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  };
  await Promise.allSettled(paths.map(visit));
}

/**
 * Call this from a Server Action or Route Handler after saving: waits for
 * earlier rebuilds, runs `invalidate` (updateTag in an action,
 * revalidateTag with expire 0 in a route), then rebuilds `paths` after the
 * response is sent. A failure only means a rebuild waits for a visitor.
 */
export async function refreshPages(invalidate: () => void, host: string | null, paths: string[]): Promise<void> {
  await queue.settle();
  invalidate();
  const start = queue.reserve(() => visitPages(host, paths));
  after(start);
}
