import type { z } from "zod";
import { pending } from "./helpers";
import type { fulfillmentSettings, pickupDate, pickupPlace } from "./schema";

/**
 * How online orders reach customers. Under the Texas Cottage Food Law every
 * online order must be personally delivered by Bo’s (the operator, an
 * employee or a household member) or handed over in person. There is no
 * conventional shipping.
 *
 * With PRODUCT_SOURCE=database these are edited in /admin/delivery, and
 * this file is only the starting copy (migration 8 copies it in).
 *
 * Delivery is offered on the chosen weekdays; pickup on dates at pickup
 * places. A method is offered at checkout only when its feature flag is on
 * (FEATURE_LOCAL_DELIVERY / FEATURE_LOCAL_PICKUP), it is enabled here, and
 * every value it needs is `verified`. Orders for a date close at
 * `orderCutoff` the day before. Delivery also needs its range: checkout
 * looks the address up and refuses one further than `range.miles` from the
 * base (if the lookup fails, the order goes through marked "distance not
 * checked"). Checkout enforces all of this on the server.
 *
 * A pickup place's address is shown on the site: public places only, never
 * the family's home.
 */
export const fulfillment = {
  bookAheadWeeks: 2,
  orderCutoff: pending("Order deadline (the day before) to be set by Bo’s"),
  localDelivery: {
    enabled: true,
    zipCodes: pending("Delivery ZIP codes to be chosen by Bo’s"),
    areaDescription: pending("Delivery area description to be written once ZIP codes are chosen"),
    feeCents: pending("Delivery fee to be set by Bo’s"),
    minimumOrderCents: pending("Minimum order for delivery to be set by Bo’s"),
    weekdays: pending("Delivery days to be set by Bo’s"),
    skipDates: [],
    range: pending("Delivery range (base point and miles) to be set by Bo’s"),
  },
  pickupEnabled: true,
} satisfies z.input<typeof fulfillmentSettings>;

export const pickupPlaces: z.input<typeof pickupPlace>[] = [];

export const pickupDates: z.input<typeof pickupDate>[] = [];
