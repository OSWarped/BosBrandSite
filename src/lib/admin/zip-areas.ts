import "server-only";
import type { DB } from "@/lib/db/database";
import { readZipAreas, writeZipArea } from "@/lib/db/fulfillment-store";
import { type GeoDeps, zipOutline } from "@/lib/geo/census";

/** At most this many outlines are fetched per save, so a save never takes long; the rest come with the next save. */
export const OUTLINES_PER_SAVE = 25;

export type OutlineFetch = { fetched: string[]; noArea: string[]; failed: string[]; later: string[] };

/**
 * Fetches and stores the outline of each delivery ZIP code that doesn't
 * have one yet, for the delivery area map. A failure only leaves that ZIP
 * off the map (the ZIP check at checkout doesn't need it); saving again
 * retries. Outlines already stored are kept: ZIP areas rarely change.
 */
export async function fetchMissingOutlines(db: DB, zips: readonly string[], deps: GeoDeps = {}, now = new Date()): Promise<OutlineFetch> {
  const stored = new Set(readZipAreas(db, zips).map((a) => a.zip));
  const missing = zips.filter((z) => !stored.has(z));
  const result: OutlineFetch = { fetched: [], noArea: [], failed: [], later: missing.slice(OUTLINES_PER_SAVE) };
  for (const zip of missing.slice(0, OUTLINES_PER_SAVE)) {
    try {
      const outline = await zipOutline(zip, deps);
      writeZipArea(db, zip, outline, now.toISOString());
      (outline ? result.fetched : result.noArea).push(zip);
    } catch (error) {
      console.warn(`[delivery map] outline for ${zip} not fetched: ${error instanceof Error ? error.message : error}`);
      result.failed.push(zip);
    }
  }
  return result;
}

const list = (zips: string[]) => zips.join(", ");

/** What to tell the admin after saving, or null if there's nothing to say. */
export function outlineMessage(r: OutlineFetch): string | null {
  const parts = [
    r.fetched.length > 0 && `Map outlines added for ${list(r.fetched)}.`,
    r.noArea.length > 0 && `The Census has no area for ${list(r.noArea)} (often a P.O. box ZIP), so it isn’t drawn on the map.`,
    r.failed.length > 0 && `Couldn’t fetch the map outline for ${list(r.failed)}; save again later to retry. Checkout still accepts these ZIP codes.`,
    r.later.length > 0 && `${r.later.length} more outline(s) will be fetched when you save again.`,
  ].filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(" ") : null;
}
