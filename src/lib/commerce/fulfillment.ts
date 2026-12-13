import { z } from "zod";
import type { Features } from "@/config/features";
import type { FulfillmentSettings } from "@/content/schema";

/**
 * Local delivery and pickup: the only ways online orders are fulfilled under
 * the Texas Cottage Food Law (personal delivery by Bo’s, or an in-person
 * handover). Plain functions with no server or browser dependencies, so the
 * checkout form and the server apply the same rules; the server always
 * re-checks everything.
 */

export type Fulfillment = "delivery" | "pickup";

export type DeliveryOption = {
  zipCodes: string[];
  areaDescription: string;
  feeCents: number;
  minimumOrderCents: number;
  days: string[];
};

export type PickupOption = {
  id: string;
  name: string;
  description: string;
  /** Public places only (e.g. a market); never a home address. */
  address?: string;
  windows: string[];
};

export type FulfillmentOptions = { delivery: DeliveryOption | null; pickup: PickupOption[] };

/**
 * What can be offered right now: a method needs its feature flag, must be
 * enabled in the content, and every value it depends on must be verified.
 */
export function fulfillmentOptions(
  features: Pick<Features, "commerce" | "localDelivery" | "localPickup">,
  settings: FulfillmentSettings,
): FulfillmentOptions {
  const d = settings.localDelivery;
  const delivery =
    features.commerce &&
    features.localDelivery &&
    d.enabled &&
    d.zipCodes.status === "verified" &&
    d.areaDescription.status === "verified" &&
    d.feeCents.status === "verified" &&
    d.minimumOrderCents.status === "verified" &&
    d.days.status === "verified"
      ? {
          zipCodes: d.zipCodes.value,
          areaDescription: d.areaDescription.value,
          feeCents: d.feeCents.value,
          minimumOrderCents: d.minimumOrderCents.value,
          days: d.days.value,
        }
      : null;

  const pickup =
    features.commerce && features.localPickup
      ? settings.pickupLocations.flatMap((loc) =>
          loc.enabled && loc.windows.status === "verified"
            ? [
                {
                  id: loc.id,
                  name: loc.name,
                  description: loc.description,
                  ...(loc.address && {
                    address: `${loc.address.street}, ${loc.address.city}, ${loc.address.state} ${loc.address.postalCode}`,
                  }),
                  windows: loc.windows.value,
                },
              ]
            : [],
        )
      : [];

  return { delivery, pickup };
}

export function availableMethods(options: FulfillmentOptions): Fulfillment[] {
  return [...(options.delivery ? (["delivery"] as const) : []), ...(options.pickup.length > 0 ? (["pickup"] as const) : [])];
}

export const fulfillmentLabels: Record<Fulfillment, string> = {
  delivery: "Local delivery",
  pickup: "Pickup",
};

// ---------------------------------------------------------------------------
// The shopper's choice, validated on the server
// ---------------------------------------------------------------------------

const line = (max: number, required: string | null) => {
  const base = z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim())
    .pipe(z.string().max(max, `Please keep this under ${max} characters.`));
  return required ? base.pipe(z.string().min(1, required)) : base;
};

export const deliveryAddressSchema = z.object({
  name: line(100, "Please enter the name for the delivery."),
  line1: line(120, "Please enter the street address."),
  line2: line(120, null),
  city: line(60, "Please enter the city."),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Please enter a 5-digit ZIP code.")
    .transform((zip) => zip.slice(0, 5)),
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^\d{10}$/, "Please enter a 10-digit phone number, so we can reach you about the delivery.")),
});
export type DeliveryAddress = z.infer<typeof deliveryAddressSchema>;
export type DeliveryField = keyof DeliveryAddress | "day";

export type FulfillmentChoice =
  | { method: "delivery"; day: string; address: DeliveryAddress; feeCents: number }
  | { method: "pickup"; location: PickupOption; window: string };

export type ChoiceResult =
  | { ok: true; choice: FulfillmentChoice }
  | { ok: false; message: string; fieldErrors?: Partial<Record<DeliveryField, string>> };

const cents = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);

/**
 * Checks the shopper's delivery or pickup choice against what is offered:
 * the delivery area (ZIP code), the minimum order, the delivery days, and the
 * pickup locations and windows. Anything else is refused.
 */
export function parseFulfillmentChoice(
  get: (key: string) => string,
  options: FulfillmentOptions,
  subtotalCents: number,
): ChoiceResult {
  const methods = availableMethods(options);
  const method = get("fulfillment") || methods[0];

  if (method === "delivery" && options.delivery) {
    const delivery = options.delivery;
    const parsed = deliveryAddressSchema.safeParse({
      name: get("name"),
      line1: get("line1"),
      line2: get("line2"),
      city: get("city"),
      zip: get("zip"),
      phone: get("phone"),
    });
    const day = get("day");
    const fieldErrors: Partial<Record<DeliveryField, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) fieldErrors[issue.path[0] as DeliveryField] ??= issue.message;
    }
    if (!delivery.days.includes(day)) fieldErrors.day = "Please choose a delivery day.";
    if (!parsed.success || fieldErrors.day) {
      return { ok: false, message: "Please check your delivery details.", fieldErrors };
    }
    if (!delivery.zipCodes.includes(parsed.data.zip)) {
      return {
        ok: false,
        message: `Sorry, we don’t deliver to ${parsed.data.zip}. Local delivery covers ${delivery.areaDescription}.`,
        fieldErrors: { zip: "Outside our delivery area." },
      };
    }
    if (subtotalCents < delivery.minimumOrderCents) {
      return { ok: false, message: `Local delivery needs an order of at least ${cents(delivery.minimumOrderCents)}.` };
    }
    return { ok: true, choice: { method: "delivery", day, address: parsed.data, feeCents: delivery.feeCents } };
  }

  if (method === "pickup" && options.pickup.length > 0) {
    const location = options.pickup.find((l) => l.id === get("location"));
    if (!location) return { ok: false, message: "Please choose a pickup location." };
    const window = get("window");
    if (!location.windows.includes(window)) return { ok: false, message: "Please choose a pickup time." };
    return { ok: true, choice: { method: "pickup", location, window } };
  }

  return { ok: false, message: "Please choose delivery or pickup." };
}
