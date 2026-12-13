/**
 * Texas Cottage Food Law wording and limits (Health and Safety Code ch. 437,
 * as amended by SB 541, effective September 1, 2025; DSHS guidance:
 * https://www.dshs.texas.gov/retail-food-establishments/texas-cottage-food-production).
 *
 * Safe to import anywhere, including client components: nothing here is secret.
 */

/**
 * Required label statement. Show it exactly as written: never paraphrase,
 * abbreviate or replace it with a generic "homemade" disclaimer.
 */
export const COTTAGE_FOOD_DISCLOSURE =
  "THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.";

/** Shown on product pages, the bag, checkout, the delivery page and the FAQ while selling online. */
export const COTTAGE_FOOD_NOTICE =
  "Bo’s currently operates under the Texas Cottage Food Law. Our products are available through local personal delivery and designated in-person pickup locations. Conventional shipping is not currently available.";

/** Annual gross income limit for a cottage food production operation, in cents. */
export const ANNUAL_SALES_LIMIT_CENTS = 150_000_00;

/** Internal warning levels (business controls; only the limit itself is statutory). */
export const SALES_THRESHOLDS = [
  { atCents: 75_000_00, level: "info", action: "Informational notice" },
  { atCents: 100_000_00, level: "plan", action: "Begin commercial expansion planning" },
  { atCents: 125_000_00, level: "warning", action: "Escalated compliance warning" },
  { atCents: 140_000_00, level: "review", action: "Immediate management review" },
] as const;
