import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { marketEvents as eventFiles, markets as marketFiles } from "@/content/markets";
import { type Market, type MarketEvent, market as marketSchema, marketEvent as eventSchema } from "@/content/schema";
import { getAppDatabase } from "@/lib/db/app-database";
import { readEvents, readMarkets } from "@/lib/db/market-store";

/**
 * The one place markets and market dates are read from. They follow
 * PRODUCT_SOURCE: src/content/markets.ts by default, the database (edited in
 * /admin/markets) with PRODUCT_SOURCE=database. Hidden markets are filtered
 * in src/lib/content.ts.
 */
export const MARKETS_CACHE_TAG = "markets";

export type MarketData = { markets: Market[]; events: MarketEvent[] };

let fromFiles: MarketData | undefined;

export function readAllMarkets(): MarketData {
  if (getEnv().PRODUCT_SOURCE === "database") {
    const db = getAppDatabase();
    return { markets: readMarkets(db), events: readEvents(db) };
  }
  fromFiles ??= { markets: z.array(marketSchema).parse(marketFiles), events: z.array(eventSchema).parse(eventFiles) };
  return fromFiles;
}

/**
 * Cached for pages. Saving in /admin refreshes it at once with
 * updateTag(MARKETS_CACHE_TAG); otherwise it refreshes hourly, which also
 * drops past dates.
 */
export async function loadMarkets(): Promise<MarketData> {
  "use cache";
  cacheTag(MARKETS_CACHE_TAG);
  cacheLife("hours");
  return readAllMarkets();
}
