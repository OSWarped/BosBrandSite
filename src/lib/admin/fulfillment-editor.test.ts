import { beforeEach, describe, expect, it } from "vitest";
import { fulfillment as startingSettings, pickupDates, pickupPlaces } from "@/content/fulfillment";
import { fulfillmentOptions } from "@/lib/commerce/fulfillment";
import { type DB, migrate, openDatabase } from "../db/database";
import {
  fulfillmentHistory,
  importFulfillment,
  readPickupDate,
  readPickupDates,
  readPlace,
  readSettings,
} from "../db/fulfillment-store";
import { createMarket } from "./market-editor";
import {
  addPickupDates,
  createPlace,
  currentSettings,
  deletePickupDate,
  deletePlace,
  missingSettings,
  parsePin,
  pickupDateToValues,
  placeToValues,
  settingsToValues,
  updatePickupDate,
  updatePlace,
  updateSettings,
} from "./fulfillment-editor";

const today = "2027-01-12";
const who = { username: "bo", now: new Date("2027-01-12T16:00:00Z"), today };
const ok = <T,>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};
const errors = (r: { ok: boolean; errors?: Record<string, string> }) => (r.ok ? {} : r.errors);
const filled = {
  deliveryEnabled: "yes",
  weekdays: "friday,tuesday",
  zipCodes: "77441, 77494 77441",
  areaDescription: "Fulshear and nearby",
  fee: "5",
  minimum: "20.00",
  skipDates: "2027-01-19\n2026-12-25",
  rangeBase: "29.6927, -95.8977",
  rangeMiles: "12.25",
  cutoff: "12:00",
  bookAheadWeeks: "2",
  pickupEnabled: "yes",
  missedPickupNote: "Collect it at the next market.",
};
const place = (changes: Record<string, string> = {}) => ({
  name: "Library lot",
  details: "By the book drop, look for the navy tent",
  street: "1 Main St",
  city: "Fulshear",
  state: "",
  postalCode: "77441",
  pin: "",
  marketId: "",
  status: "published",
  publicAddress: "yes",
  ...changes,
});
const pickup = (changes: Record<string, string> = {}) => ({ date: "2027-01-16", startTime: "09:00", endTime: "11:00", status: "scheduled", note: "", repeatWeeks: "1", ...changes });

let db: DB;
beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
});

describe("settings", () => {
  it("starts with nothing confirmed, and the import copies that in once", () => {
    const start = currentSettings(db, startingSettings);
    expect(missingSettings(start)).toEqual({
      delivery: ["delivery days", "ZIP codes", "area description", "delivery fee", "minimum order", "delivery range"],
      both: ["order deadline"],
    });
    const change = { changedBy: "cli:test", reason: "Imported", at: "2027-01-01T00:00:00Z" };
    expect(importFulfillment(db, { settings: startingSettings, places: pickupPlaces, dates: pickupDates }, change)).toEqual({ imported: true, places: 0, dates: 0 });
    expect(importFulfillment(db, { settings: startingSettings, places: [], dates: [] }, change).imported).toBe(false);
    expect(readSettings(db)).toEqual(start);
  });

  it("confirms what's filled in, tidying it", () => {
    expect(ok(updateSettings(db, filled, startingSettings, who)).changed).toBe(true);
    const s = readSettings(db)!;
    expect(s).toEqual({
      bookAheadWeeks: 2,
      orderCutoff: { status: "verified", value: "12:00" },
      missedPickupNote: "Collect it at the next market.",
      localDelivery: {
        enabled: true,
        zipCodes: { status: "verified", value: ["77441", "77494"] },
        areaDescription: { status: "verified", value: "Fulshear and nearby" },
        feeCents: { status: "verified", value: 500 },
        minimumOrderCents: { status: "verified", value: 2000 },
        // In week order; the past skip date is dropped.
        weekdays: { status: "verified", value: ["tuesday", "friday"] },
        skipDates: ["2027-01-19"],
        // Miles to a tenth.
        range: { status: "verified", value: { base: { lat: 29.6927, lng: -95.8977 }, miles: 12.3 } },
      },
      pickupEnabled: true,
    });
    expect(missingSettings(s)).toEqual({ delivery: [], both: [] });
    expect(ok(updateSettings(db, settingsToValues(s), startingSettings, who)).changed).toBe(false);
    expect(fulfillmentHistory(db, null).map((r) => r.reason)).toEqual(["Settings edited."]);
  });

  it("puts a blank back to not confirmed, keeping its note; 0 is a real fee", () => {
    ok(updateSettings(db, filled, startingSettings, who));
    ok(updateSettings(db, { ...filled, fee: "0", minimum: "", cutoff: "", weekdays: "" }, startingSettings, who));
    const s = readSettings(db)!;
    expect(s.localDelivery.feeCents).toEqual({ status: "verified", value: 0 });
    expect(s.localDelivery.minimumOrderCents).toEqual({ status: "pending", note: "Minimum order to be set" });
    expect(s.localDelivery.weekdays.status).toBe("pending");
    expect(s.orderCutoff.status).toBe("pending");
    expect(fulfillmentOptions({ commerce: true, localDelivery: true, localPickup: true }, { settings: s, places: [], dates: [] }).delivery).toBeNull();
  });

  it("needs both the base and the miles for the range, or neither", () => {
    ok(updateSettings(db, filled, startingSettings, who));
    expect(errors(updateSettings(db, { ...filled, rangeMiles: "" }, startingSettings, who))).toEqual({ rangeMiles: expect.any(String) });
    expect(errors(updateSettings(db, { ...filled, rangeBase: "" }, startingSettings, who))).toEqual({ rangeBase: expect.any(String) });
    expect(errors(updateSettings(db, { ...filled, rangeMiles: "80" }, startingSettings, who))).toEqual({ rangeMiles: expect.any(String) });
    expect(errors(updateSettings(db, { ...filled, rangeBase: "-95.9, 29.7" }, startingSettings, who))).toEqual({ rangeBase: expect.stringMatching(/isn’t in Texas/) });
    ok(updateSettings(db, { ...filled, rangeBase: "", rangeMiles: "" }, startingSettings, who));
    const s = readSettings(db)!;
    expect(s.localDelivery.range).toEqual({ status: "pending", note: "Delivery range to be set" });
    expect(missingSettings(s).delivery).toEqual(["delivery range"]);
  });

  it("explains mistakes", () => {
    expect(errors(updateSettings(db, { ...filled, zipCodes: "77441, 7744", fee: "five", weekdays: "funday", skipDates: "Dec 25", cutoff: "noon", bookAheadWeeks: "5" }, startingSettings, who))).toEqual({
      zipCodes: "“7744” isn’t a 5-digit ZIP code.",
      fee: expect.any(String),
      weekdays: expect.any(String),
      skipDates: expect.any(String),
      cutoff: expect.any(String),
      bookAheadWeeks: expect.any(String),
    });
    expect(readSettings(db)).toBeNull();
  });
});

describe("pickup places", () => {
  it("reads pins as people paste them, and refuses ones outside Texas", () => {
    expect(parsePin("29.6931, -95.8987")).toEqual({ lat: 29.6931, lng: -95.8987 });
    expect(parsePin("(29.69312345678, -95.89871234567)")).toEqual({ lat: 29.693123, lng: -95.898712 });
    expect(parsePin("29.6931 -95.8987")).toEqual({ lat: 29.6931, lng: -95.8987 });
    expect(parsePin("")).toBeNull();
    expect(parsePin("-95.8987, 29.6931")).toMatch(/isn’t in Texas/);
    expect(parsePin("north of the gate")).toMatch(/latitude, longitude/);
  });

  it("adds a place, needing the public-place tick for its address", () => {
    expect(errors(createPlace(db, place({ publicAddress: "" }), who))).toHaveProperty("publicAddress");
    expect(errors(createPlace(db, place({ name: "", details: "", street: "", postalCode: "7744", state: "OK", pin: "1, 2" }), who))).toEqual({
      name: expect.any(String),
      details: expect.any(String),
      street: expect.any(String),
      postalCode: expect.any(String),
      state: expect.any(String),
      pin: expect.any(String),
    });
    const id = ok(createPlace(db, place({ pin: "29.6931, -95.8987" }), who));
    expect(id).toBe("library-lot");
    expect(readPlace(db, id)).toEqual({
      id,
      status: "published",
      name: "Library lot",
      details: "By the book drop, look for the navy tent",
      address: { street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441" },
      pin: { lat: 29.6931, lng: -95.8987 },
    });
  });

  it("asks again for the tick only when the address changes", () => {
    const id = ok(createPlace(db, place(), who));
    const values = placeToValues(readPlace(db, id)!);
    expect(values.publicAddress).toBe("");
    expect(ok(updatePlace(db, id, values, who)).changed).toBe(false);
    expect(ok(updatePlace(db, id, { ...values, details: "By the flagpole", status: "draft" }, who)).changed).toBe(true);
    expect(errors(updatePlace(db, id, { ...values, status: "draft", street: "9 Oak St" }, who))).toHaveProperty("publicAddress");
    expect(ok(updatePlace(db, id, { ...values, status: "draft", street: "9 Oak St", publicAddress: "yes" }, who)).changed).toBe(true);
    expect(fulfillmentHistory(db, id).map((r) => r.reason)).toEqual(["Edited.", "Hidden.", "Added."]);
  });

  it("fills in a market's name and address", () => {
    const marketId = ok(
      createMarket(db, { name: "Fulshear Farmers Market", street: "2 Market Sq", city: "Fulshear", state: "TX", postalCode: "77441", regularSchedule: "", websiteUrl: "", directionsUrl: "", description: "", status: "published" }, who),
    );
    const id = ok(createPlace(db, place({ name: "", street: "", city: "", postalCode: "", marketId }), who));
    expect(readPlace(db, id)).toMatchObject({ name: "Fulshear Farmers Market", marketId, address: { street: "2 Market Sq", postalCode: "77441" } });
    expect(errors(createPlace(db, place({ marketId: "nope" }), who))).toHaveProperty("marketId");
  });

  it("deletes a place only if it never had pickups", () => {
    const a = ok(createPlace(db, place(), who));
    const b = ok(createPlace(db, place({ name: "Park" }), who));
    ok(addPickupDates(db, b, pickup(), who));
    deletePlace(db, a, who);
    expect(readPlace(db, a)).toBeNull();
    expect(() => deletePlace(db, b, who)).toThrow(/Hide it instead/);
    // Its id stays taken.
    expect(ok(createPlace(db, place(), who))).toBe("library-lot-2");
  });
});

describe("pickup dates", () => {
  let placeId: string;
  beforeEach(() => {
    placeId = ok(createPlace(db, place(), who));
  });

  it("adds one or several weekly pickups, refusing clashes and past days", () => {
    expect(ok(addPickupDates(db, placeId, pickup({ repeatWeeks: "3" }), who))).toEqual([
      "library-lot-2027-01-16",
      "library-lot-2027-01-23",
      "library-lot-2027-01-30",
    ]);
    expect(errors(addPickupDates(db, placeId, pickup({ date: "2027-01-23" }), who))).toHaveProperty("date");
    expect(errors(addPickupDates(db, placeId, pickup({ date: today }), who))).toHaveProperty("date");
    expect(errors(addPickupDates(db, placeId, pickup({ startTime: "11:00", endTime: "09:00" }), who))).toHaveProperty("endTime");
    expect(errors(addPickupDates(db, "nope", pickup(), who))).toHaveProperty("form");
    expect(readPickupDates(db, placeId)).toHaveLength(3);
  });

  it("cancels, edits and deletes a pickup, keeping the history", () => {
    const [id] = ok(addPickupDates(db, placeId, pickup(), who));
    const values = pickupDateToValues(readPickupDate(db, id)!);
    expect(ok(updatePickupDate(db, id, values, who)).changed).toBe(false);
    ok(updatePickupDate(db, id, { ...values, status: "cancelled", note: "Rained out" }, who));
    expect(readPickupDate(db, id)).toMatchObject({ status: "cancelled", note: "Rained out" });
    // A past pickup can still get a note, but can't be moved to the past.
    expect(ok(updatePickupDate(db, id, { ...values, status: "cancelled", note: "x" }, { ...who, today: "2027-02-01" })).changed).toBe(true);
    expect(errors(updatePickupDate(db, id, { ...values, date: "2027-01-10" }, who))).toHaveProperty("date");
    expect(deletePickupDate(db, id, who)).toBe(placeId);
    expect(readPickupDate(db, id)).toBeNull();
    expect(fulfillmentHistory(db, placeId).map((r) => r.reason)).toEqual(["Pickup deleted.", "Pickup edited.", "Pickup cancelled.", "Pickup added.", "Added."]);
    expect(() => db.prepare("DELETE FROM fulfillment_revisions").run()).toThrow(/append-only/);
  });
});
