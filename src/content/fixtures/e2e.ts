import type { z } from "zod";
import { verified } from "../helpers";
import type { fulfillmentSettings, pickupDate, pickupPlace, product } from "../schema";

/**
 * TEST CONTENT for the automated commerce tests (CONTENT_FIXTURES=e2e, which
 * is refused on every deployment; see src/config/env.ts). Every value is
 * fake and labelled "E2E". Never real business facts.
 */
type ProductInput = z.input<typeof product>;

export function e2eProduct(p: ProductInput): ProductInput {
  if (p.slug !== "the-original") return p;
  return {
    ...p,
    availability: "online",
    ingredients: verified(["E2E test ingredient"]),
    allergens: verified({ contains: ["E2E test allergen"], crossContact: "E2E test cross-contact advisory." }),
    storage: verified("E2E test storage instructions."),
    tcs: verified("non-tcs"),
    recipeVersion: "e2e-1",
    review: { label: true, safety: true },
    variants: p.variants.map((v) => ({ ...v, price: verified({ amountCents: 1234, currency: "USD" }) })),
  };
}

/** A date `days` after today in Texas, for fixtures that must stay in the future. */
const texasDate = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + days * 86_400_000));

export const e2eFulfillment: z.input<typeof fulfillmentSettings> = {
  bookAheadWeeks: 2,
  orderCutoff: verified("23:59"),
  missedPickupNote: "E2E missed pickup note.",
  localDelivery: {
    enabled: true,
    zipCodes: verified(["77441"]),
    areaDescription: verified("E2E Town"),
    feeCents: verified(500),
    minimumOrderCents: verified(1000),
    weekdays: verified(["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]),
    skipDates: [],
    range: verified({ base: { lat: 29.6927, lng: -95.8977 }, miles: 15 }),
  },
  pickupEnabled: true,
};

/** A made-up outline for the e2e ZIP code (a small square near Fulshear), for the delivery area map. */
export const e2eZipAreas: { zip: string; geometry: { type: "Polygon"; coordinates: number[][][] } }[] = [
  {
    zip: "77441",
    geometry: {
      type: "Polygon",
      coordinates: [[[-95.93, 29.67], [-95.87, 29.67], [-95.87, 29.72], [-95.93, 29.72], [-95.93, 29.67]]],
    },
  },
];

export const e2ePickupPlaces: z.input<typeof pickupPlace>[] = [
  {
    id: "e2e-market",
    name: "E2E Market booth",
    details: "E2E test pickup location.",
    address: { street: "1 E2E Street", city: "Fulshear", state: "TX", postalCode: "77441" },
    pin: { lat: 29.6931, lng: -95.8987 },
  },
];

/** Three days out: always bookable, whatever the time of day. */
export const e2ePickupDates = (): z.input<typeof pickupDate>[] => [
  { id: "e2e-pickup", placeId: "e2e-market", date: texasDate(3), startTime: "09:00", endTime: "11:00", status: "scheduled" },
];
