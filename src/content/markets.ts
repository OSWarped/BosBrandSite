import type { z } from "zod";
import type { market, marketEvent, retailPartner } from "./schema";

/**
 * Farmers markets, event dates and retail partners.
 *
 * Intentionally empty: no market has been confirmed yet. The Find Us page
 * shows a “dates coming soon” state until entries are added here.
 *
 * Example market:
 *   {
 *     id: "example-farmers-market",
 *     name: "Example Farmers Market",
 *     address: { street: "123 Main St", city: "Fulshear", state: "TX", postalCode: "77441" },
 *     regularSchedule: "Saturdays, 8 am – noon",
 *     directionsUrl: "https://maps.google.com/?q=...",
 *     websiteUrl: "https://example.com",
 *   }
 *
 * Example event (dates are YYYY-MM-DD, times are 24-hour local Texas time):
 *   {
 *     id: "example-2027-01-09",
 *     marketId: "example-farmers-market",
 *     date: "2027-01-09",
 *     startTime: "08:00",
 *     endTime: "12:00",
 *     status: "scheduled",          // or "cancelled" / "tentative"
 *     note: "Weather permitting",   // optional announcement
 *     products: ["the-original"],
 *   }
 */
export const markets: z.input<typeof market>[] = [];

export const marketEvents: z.input<typeof marketEvent>[] = [];

export const retailPartners: z.input<typeof retailPartner>[] = [];
