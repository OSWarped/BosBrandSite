import "server-only";
import { getEnv } from "@/config/env";

/**
 * After an invalidation, Next.js serves a prerendered page's old copy once
 * more while it rebuilds it in the background. Visiting the affected pages
 * here makes that happen now, so visitors don't get the old version (if
 * nobody visited for an hour, the first visitor would). It runs after the
 * action's response (after()), once the invalidation has taken effect.
 * Same server only (never a host taken on trust from the request), fixed
 * paths, short timeout; a failure only means the rebuild waits for a visitor.
 */
export async function rebuildPages(host: string | null, paths: string[]): Promise<void> {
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
