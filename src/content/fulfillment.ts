import type { z } from "zod";
import { pending } from "./helpers";
import type { fulfillmentSettings } from "./schema";

/**
 * How online orders reach customers. Under the Texas Cottage Food Law every
 * online order must be personally delivered by Bo’s (the operator, an
 * employee or a household member) or handed over in person. There is no
 * conventional shipping.
 *
 * A method is offered at checkout only when its feature flag is on
 * (FEATURE_LOCAL_DELIVERY / FEATURE_LOCAL_PICKUP), it is `enabled` here, and
 * every value it needs is `verified`. Checkout enforces all of this on the
 * server: ZIP codes, minimum order, days, locations and windows.
 *
 * Never put the family's home address here. For pickup at home, describe it
 * (“in Fulshear, by appointment”) and send the address after the order.
 */
export const fulfillment = {
  localDelivery: {
    enabled: true,
    zipCodes: pending("Delivery ZIP codes to be chosen by Bo’s"),
    areaDescription: pending("Delivery area description to be written once ZIP codes are chosen"),
    feeCents: pending("Delivery fee to be set by Bo’s"),
    minimumOrderCents: pending("Minimum order for delivery to be set by Bo’s"),
    days: pending("Delivery days to be set by Bo’s"),
  },
  pickupLocations: [
    {
      id: "fulshear",
      name: "Pickup in Fulshear",
      description: "Collect your order from us in Fulshear, Texas. We’ll send the pickup details after you order.",
      windows: pending("Pickup windows to be set by Bo’s"),
      // Example only until Bo’s confirms pickup will be offered this way.
      enabled: false,
    },
  ],
} satisfies z.input<typeof fulfillmentSettings>;
