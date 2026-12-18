import { describe, expect, it } from "vitest";
import { pending, verified } from "@/content/helpers";
import { fulfillment as settingsFile } from "@/content/fulfillment";
import { type FulfillmentSettings, type PickupDate, type PickupPlace, fulfillmentSettings } from "@/content/schema";
import {
  type FulfillmentData,
  type FulfillmentOptions,
  DISTANCE_NOT_CHECKED,
  availableMethods,
  checkDeliveryDistance,
  deliveryDates,
  fulfillmentOptions,
  parseFulfillmentChoice,
  placeMapUrl,
  texasClock,
} from "./fulfillment";

const on = { commerce: true, localDelivery: true, localPickup: true };
/** Tuesday, January 12, 2027, 10 am in Texas (CST, UTC−6). */
const now = new Date("2027-01-12T16:00:00Z");

/** Test settings, not real business details. */
const settings: FulfillmentSettings = {
  bookAheadWeeks: 2,
  orderCutoff: verified("12:00"),
  missedPickupNote: "Test note",
  localDelivery: {
    enabled: true,
    zipCodes: verified(["77441", "77494"]),
    areaDescription: verified("Test Town"),
    feeCents: verified(500),
    minimumOrderCents: verified(2000),
    weekdays: verified(["tuesday", "friday"]),
    skipDates: [],
    range: verified({ base: { lat: 29.6927, lng: -95.8977 }, miles: 10 }),
  },
  pickupEnabled: true,
};
const place = (id: string, changes: Partial<PickupPlace> = {}): PickupPlace => ({
  id,
  status: "published",
  name: `Place ${id}`,
  details: "By the gate",
  address: { street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441" },
  ...changes,
});
const pickup = (id: string, placeId: string, date: string, changes: Partial<PickupDate> = {}): PickupDate => ({
  id,
  placeId,
  date,
  startTime: "09:00",
  endTime: "11:00",
  status: "scheduled",
  ...changes,
});
const data: FulfillmentData = {
  settings,
  places: [place("market", { pin: { lat: 29.6931, lng: -95.8987 } }), place("hidden", { status: "draft" })],
  dates: [
    pickup("saturday", "market", "2027-01-16"),
    pickup("tomorrow", "market", "2027-01-13", { startTime: "16:00", endTime: "18:30", note: "Bring a bag" }),
    pickup("hidden-place", "hidden", "2027-01-16"),
    pickup("cancelled", "market", "2027-01-23", { status: "cancelled" }),
    pickup("too-far", "market", "2027-02-20"),
    pickup("today", "market", "2027-01-12"),
  ],
};
const options = fulfillmentOptions(on, data, now);

const form = (values: Record<string, string>) => (key: string) => values[key] ?? "";
const address = { name: "A Shopper", line1: "1 Main St", city: "Fulshear", zip: "77441", phone: "(281) 555-0100" };

describe("dates in Texas", () => {
  it("reads the clock in Texas, across daylight saving", () => {
    expect(texasClock(now)).toEqual({ date: "2027-01-12", time: "10:00" });
    // 04:30 UTC on July 1 is still June 30 in Texas (CDT, UTC−5).
    expect(texasClock(new Date("2027-07-01T04:30:00Z"))).toEqual({ date: "2027-06-30", time: "23:30" });
    expect(texasClock(new Date("2027-01-12T06:00:00Z"))).toEqual({ date: "2027-01-12", time: "00:00" });
  });

  it("offers the chosen weekdays within the window, until noon the day before", () => {
    const dates = (at: Date, skip: string[] = []) => deliveryDates(["tuesday", "friday"], skip, "12:00", 2, at).map((d) => d.date);
    expect(dates(now)).toEqual(["2027-01-15", "2027-01-19", "2027-01-22", "2027-01-26"]);
    // Thursday 11:59 am: Friday is still open; at noon it closes.
    expect(dates(new Date("2027-01-14T17:59:00Z"))[0]).toBe("2027-01-15");
    expect(dates(new Date("2027-01-14T18:00:00Z"))[0]).toBe("2027-01-19");
    expect(dates(now, ["2027-01-19"])).toEqual(["2027-01-15", "2027-01-22", "2027-01-26"]);
    expect(deliveryDates(["tuesday"], [], "12:00", 1, now).map((d) => d.label)).toEqual(["Tuesday, January 19"]);
  });

  it("links a pin, or searches for the address", () => {
    expect(placeMapUrl(data.places[0])).toBe("https://www.google.com/maps/search/?api=1&query=29.693100%2C-95.898700");
    expect(placeMapUrl(place("x"))).toBe(
      "https://www.google.com/maps/search/?api=1&query=Place%20x%2C%201%20Main%20St%2C%20Fulshear%2C%20TX%2077441",
    );
  });
});

describe("fulfillmentOptions", () => {
  it("offers nothing from the starting settings: nothing is confirmed", () => {
    const start = { settings: fulfillmentSettings.parse(settingsFile), places: [], dates: [] };
    expect(availableMethods(fulfillmentOptions(on, start, now))).toEqual([]);
  });

  it("needs the feature flags", () => {
    expect(availableMethods(fulfillmentOptions({ ...on, commerce: false }, data, now))).toEqual([]);
    expect(availableMethods(fulfillmentOptions({ ...on, localDelivery: false }, data, now))).toEqual(["pickup"]);
    expect(availableMethods(fulfillmentOptions({ ...on, localPickup: false }, data, now))).toEqual(["delivery"]);
  });

  it("offers only switched-on, confirmed methods", () => {
    const with_ = (changes: Partial<FulfillmentSettings["localDelivery"]>) =>
      fulfillmentOptions(on, { ...data, settings: { ...settings, localDelivery: { ...settings.localDelivery, ...changes } } }, now);
    expect(with_({ feeCents: pending("tbc") }).delivery).toBeNull();
    expect(with_({ weekdays: pending("tbc") }).delivery).toBeNull();
    expect(with_({ enabled: false }).delivery).toBeNull();
    // Both checks are required: no range, no delivery.
    expect(with_({ range: pending("tbc") }).delivery).toBeNull();
    expect(fulfillmentOptions(on, data, now).delivery?.miles).toBe(10);
    // No deadline, nothing at all.
    const noCutoff = fulfillmentOptions(on, { ...data, settings: { ...settings, orderCutoff: pending("tbc") } }, now);
    expect(availableMethods(noCutoff)).toEqual([]);
    expect(fulfillmentOptions(on, { ...data, settings: { ...settings, pickupEnabled: false } }, now).pickup).toEqual([]);
  });

  it("offers delivery only while it has dates", () => {
    const none = fulfillmentOptions(on, { ...data, settings: { ...settings, bookAheadWeeks: 1, localDelivery: { ...settings.localDelivery, weekdays: verified(["wednesday"]), skipDates: ["2027-01-13"] } } }, now);
    expect(none.delivery?.dates).toEqual([]);
    expect(availableMethods(none)).toEqual(["pickup"]);
  });

  it("offers pickups at shown places, still open and within the window, soonest first", () => {
    expect(options.pickup.map((p) => p.id)).toEqual(["tomorrow", "saturday"]);
    expect(options.pickup[0]).toEqual({
      id: "tomorrow",
      name: "Place market",
      details: "By the gate",
      address: "1 Main St, Fulshear, TX 77441",
      mapUrl: expect.stringContaining("29.693100"),
      date: "2027-01-13",
      when: "Wednesday, January 13, 4 pm – 6:30 pm",
      note: "Bring a bag",
    });
    expect(options.cancelledPickups.map((p) => p.id)).toEqual(["cancelled"]);
    expect(options).toMatchObject({ cutoff: "12:00", missedPickupNote: "Test note", bookAheadWeeks: 2 });
    // After noon, tomorrow's pickup closes.
    expect(fulfillmentOptions(on, data, new Date("2027-01-12T18:00:00Z")).pickup.map((p) => p.id)).toEqual(["saturday"]);
  });
});

describe("parseFulfillmentChoice", () => {
  it("accepts a delivery date on offer inside the area and normalizes the details", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "2027-01-15", ...address, zip: "77441-1234" }), options, 2400);
    expect(result).toEqual({
      ok: true,
      choice: {
        method: "delivery",
        date: "2027-01-15",
        day: "Friday, January 15",
        feeCents: 500,
        address: { name: "A Shopper", line1: "1 Main St", line2: "", city: "Fulshear", zip: "77441", phone: "2815550100" },
      },
    });
  });

  it("refuses ZIP codes outside the delivery area", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "2027-01-15", ...address, zip: "10001" }), options, 2400);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("don’t deliver to 10001"), fieldErrors: { zip: expect.any(String) } });
  });

  it("enforces the minimum order and the dates on offer", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "delivery", day: "2027-01-15", ...address }), options, 1999)).toMatchObject({
      ok: false,
      message: "Local delivery needs an order of at least $20.00.",
    });
    for (const day of ["2027-01-13", "2027-01-12", "2027-02-05", "Friday", ""]) {
      expect(parseFulfillmentChoice(form({ fulfillment: "delivery", day, ...address }), options, 2400)).toMatchObject({
        ok: false,
        fieldErrors: { day: expect.any(String) },
      });
    }
  });

  it("reports each missing delivery field", () => {
    const result = parseFulfillmentChoice(form({ fulfillment: "delivery", day: "2027-01-15", phone: "123" }), options, 2400);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["city", "line1", "name", "phone", "zip"]);
  });

  it("accepts only pickups on offer", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "pickup", location: "saturday" }), options, 100)).toMatchObject({
      ok: true,
      choice: { method: "pickup", window: "Saturday, January 16, 9 am – 11 am", location: { id: "saturday", name: "Place market" } },
    });
    for (const location of ["cancelled", "hidden-place", "too-far", "today", "market", ""]) {
      expect(parseFulfillmentChoice(form({ fulfillment: "pickup", location }), options, 100).ok).toBe(false);
    }
  });

  it("refuses any other method, including shipping", () => {
    expect(parseFulfillmentChoice(form({ fulfillment: "shipping" }), options, 2400)).toMatchObject({ ok: false });
    const nothing: FulfillmentOptions = { delivery: null, pickup: [], cancelledPickups: [], cutoff: null, missedPickupNote: null, bookAheadWeeks: 2 };
    expect(parseFulfillmentChoice(form({ fulfillment: "delivery" }), nothing, 2400).ok).toBe(false);
  });
});

describe("checkDeliveryDistance", () => {
  const range = { base: { lat: 29.6927, lng: -95.8977 }, miles: 10 };

  it("accepts an address within the range and records the distance", () => {
    // About 3 miles north.
    const r = checkDeliveryDistance({ status: "found", point: { lat: 29.7362, lng: -95.8977 } }, range);
    expect(r).toEqual({ ok: true, distance: "3 miles" });
  });

  it("refuses an address beyond the range, saying how far", () => {
    const r = checkDeliveryDistance({ status: "found", point: { lat: 29.9, lng: -95.8977 } }, range);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe("Sorry, that address is about 14 miles from us. Local delivery reaches 10 miles.");
  });

  it("lets the ZIP check stand when the lookup finds nothing or fails", () => {
    expect(checkDeliveryDistance({ status: "not-found" }, range)).toEqual({ ok: true, distance: DISTANCE_NOT_CHECKED });
    expect(checkDeliveryDistance({ status: "failed", reason: "timed out" }, range)).toEqual({ ok: true, distance: DISTANCE_NOT_CHECKED });
  });
});
