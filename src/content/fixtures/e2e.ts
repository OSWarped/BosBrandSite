import type { z } from "zod";
import { verified } from "../helpers";
import type { fulfillmentSettings, product } from "../schema";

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

export const e2eFulfillment: z.input<typeof fulfillmentSettings> = {
  localDelivery: {
    enabled: true,
    zipCodes: verified(["77441"]),
    areaDescription: verified("E2E Town"),
    feeCents: verified(500),
    minimumOrderCents: verified(1000),
    days: verified(["E2E Tuesday", "E2E Friday"]),
  },
  pickupLocations: [
    {
      id: "e2e-market",
      name: "E2E Market booth",
      description: "E2E test pickup location.",
      windows: verified(["E2E Saturday 9–11 am"]),
      enabled: true,
    },
  ],
};
