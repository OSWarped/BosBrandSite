import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { e2eFulfillment, e2ePickupDates, e2ePickupPlaces } from "@/content/fixtures/e2e";
import { fulfillment as settingsFile, pickupDates as datesFile, pickupPlaces as placesFile } from "@/content/fulfillment";
import { fulfillmentSettings, pickupDate, pickupPlace } from "@/content/schema";
import type { FulfillmentData } from "@/lib/commerce/fulfillment";
import { getAppDatabase } from "@/lib/db/app-database";
import { readPickupDates, readPlaces, readSettings } from "@/lib/db/fulfillment-store";

/**
 * The one place delivery and pickup settings are read from. They follow
 * PRODUCT_SOURCE: src/content/fulfillment.ts by default, the database
 * (edited in /admin/delivery) with PRODUCT_SOURCE=database. The automated
 * commerce tests (CONTENT_FIXTURES=e2e) always get the fake fixture.
 */
export const FULFILLMENT_CACHE_TAG = "fulfillment";

const parse = (settings: unknown, places: unknown, dates: unknown): FulfillmentData => ({
  settings: fulfillmentSettings.parse(settings),
  places: z.array(pickupPlace).parse(places),
  dates: z.array(pickupDate).parse(dates),
});

let fromFiles: FulfillmentData | undefined;

export function readAllFulfillment(): FulfillmentData {
  const env = getEnv();
  if (env.CONTENT_FIXTURES === "e2e") return parse(e2eFulfillment, e2ePickupPlaces, e2ePickupDates());
  if (env.PRODUCT_SOURCE === "database") {
    const db = getAppDatabase();
    const settings = readSettings(db);
    // Before the settings are copied in (npm run db:migrate does it), nothing is confirmed.
    return { settings: settings ?? parse(settingsFile, [], []).settings, places: readPlaces(db), dates: readPickupDates(db) };
  }
  fromFiles ??= parse(settingsFile, placesFile, datesFile);
  return fromFiles;
}

/**
 * Cached for pages and checkout. Saving in /admin refreshes it at once with
 * updateTag(FULFILLMENT_CACHE_TAG). Which dates are open is worked out from
 * this at request time, never cached.
 */
export async function loadFulfillment(): Promise<FulfillmentData> {
  "use cache";
  cacheTag(FULFILLMENT_CACHE_TAG);
  cacheLife("hours");
  return readAllFulfillment();
}
