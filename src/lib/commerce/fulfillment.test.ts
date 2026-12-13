import { describe, expect, it } from "vitest";
import { pending, verified } from "@/content/helpers";
import type { FulfillmentSettings } from "@/content/schema";
import { getFulfillmentSettings } from "@/lib/content";
import { availableMethods, fulfillmentOptions, parseFulfillmentChoice } from "./fulfillment";

const on = { commerce: true, localDelivery: true, localPickup: true };

/** Test settings, not real business details. */
const settings: FulfillmentSettings = {
  localDelivery: {
    enabled: true,
    zipCodes: verified(["77441", "77494"]),
    areaDescription: verified("Test Town"),
    feeCents: verified(500),
    minimumOrderCents: verified(2000),
    days: verified(["Tuesday", "Friday"]),
  },
  pickupLocations: [
    { id: "market", name: "Market booth", description: "At the market", windows: verified(["Sat 9–11"]), enabled: true },
    { id: "closed", name: "Closed", description: "", windows: verified(["Any"]), enabled: false },
    { id: "unsure", name: "Unsure", description: "", windows: pending("tbc"), enabled: true },
  ],
};
const options = fulfillmentOptions(on, settings);

const form = (values: Record<string, string>) => (key: string) => values[key] ?? "";
const address = { name: "A Shopper", line1: "1 Main St", city: "Fulshear", zip: "77441", phone: "(281) 555-0100" };

describe("fulfillmentOptions", () => {
  it("offers nothing on the real site yet: settings are unconfirmed", () => {
    expect(availableMethods(fulfillmentOptions(on, getFulfillmentSettings()))).toEqual([]);
  });

  it("needs the feature flags", () => {
    expect(availableMethods(fulfillmentOptions({ ...on, commerce: false }, settings))).toEqual([]);
    expect(availableMethods(fulfillmentOptions({ ...on, localDelivery: false }, settings))).toEqual(["pickup"]);
    expect(availableMethods(fulfillmentOptions({ ...on, localPickup: false }, settings))).toEqual(["delivery"]);
  });

  it("offers only enabled, confirmed methods and locations", () => {
    expect(options.pickup.map((l) => l.id)).toEqual(["market"]);
    const noDelivery = fulfillmentOptions(on, {
      ...settings,
      localDelivery: { ...settings.localDelivery, feeCents: pending("tbc") },
    });
    expect(noDelivery.delivery).toBeNull();
    expect(fulfillmentOptions(on, { ...settings, localDelivery: { ...settings.localDelivery, enabled: false } }).delivery).toBeNull();
  });
});

describe("parseFulfillmentChoice", () => {
  it("accepts a delivery inside the area and normalizes the details", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "Tuesday", ...address, zip: "77441-1234" }), options, 2400);
    expect(result).toEqual({
      ok: true,
      choice: {
        method: "delivery",
        day: "Tuesday",
        feeCents: 500,
        address: { name: "A Shopper", line1: "1 Main St", line2: "", city: "Fulshear", zip: "77441", phone: "2815550100" },
      },
    });
  });

  it("refuses ZIP codes outside the delivery area", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "Tuesday", ...address, zip: "10001" }), options, 2400);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("don’t deliver to 10001"), fieldErrors: { zip: expect.any(String) } });
  });

  it("enforces the minimum order and the delivery days", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "delivery", day: "Tuesday", ...address }), options, 1999)).toMatchObject({
      ok: false,
      message: "Local delivery needs an order of at least $20.00.",
    });
    expect(parseFulfillmentChoice(form({ fulfillment: "delivery", day: "Sunday", ...address }), options, 2400)).toMatchObject({
      ok: false,
      fieldErrors: { day: expect.any(String) },
    });
  });

  it("reports each missing delivery field", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "Tuesday", phone: "123" }), options, 2400);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["city", "line1", "name", "phone", "zip"]);
  });

  it("accepts only offered pickup locations and times", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "pickup", location: "market", window: "Sat 9–11" }), options, 100)).toMatchObject({
      ok: true,
      choice: { method: "pickup", window: "Sat 9–11", location: { id: "market" } },
    });
    expect(parseFulfillmentChoice(form({ fulfillment: "pickup", location: "closed", window: "Any" }), options, 100).ok).toBe(false);
    expect(parseFulfillmentChoice(form({ fulfillment: "pickup", location: "market", window: "Sun" }), options, 100).ok).toBe(false);
  });

  it("refuses any other method, including shipping", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "shipping" }), options, 2400)).toMatchObject({ ok: false });
    expect(parseFulfillmentChoice(form({ fulfillment: "delivery" }), { delivery: null, pickup: [] }, 2400).ok).toBe(false);
  });
});
