import { beforeEach, describe, expect, it } from "vitest";
import { upcomingEvents } from "@/lib/content";
import { type DB, migrate, openDatabase } from "../db/database";
import { importMarkets, marketEverHadDates, marketHistory, readEvent, readEvents, readMarket, readMarkets } from "../db/market-store";
import { addDates, addDays, createMarket, deleteDate, deleteMarket, marketToValues, updateDate, updateMarket } from "./market-editor";

const today = "2027-01-04";
const who = { username: "bo", now: new Date("2027-01-04T15:00:00Z"), today };
const market = (changes: Record<string, string> = {}) => ({
  name: "Fulshear Farmers Market",
  street: "1 Main St",
  city: "Fulshear",
  state: "tx",
  postalCode: "77441",
  regularSchedule: "Saturdays, 8 am – noon",
  websiteUrl: "fulshearmarket.example",
  directionsUrl: "",
  description: "",
  status: "published",
  ...changes,
});
const date = (changes: Record<string, string> = {}) => ({
  date: "2027-01-09",
  startTime: "08:00",
  endTime: "12:00",
  status: "scheduled",
  note: "",
  repeatWeeks: "1",
  ...changes,
});
const ok = <T,>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

let db: DB;
beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
});

describe("markets", () => {
  it("creates a market from the form, tidying what it can", () => {
    const id = ok(createMarket(db, market(), who));
    expect(id).toBe("fulshear-farmers-market");
    expect(readMarket(db, id)).toEqual({
      id,
      status: "published",
      name: "Fulshear Farmers Market",
      address: { street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441" },
      regularSchedule: "Saturdays, 8 am – noon",
      websiteUrl: "https://fulshearmarket.example/",
    });
    expect(marketHistory(db, id)[0]).toMatchObject({ kind: "market", changedBy: "admin:bo", reason: "Added in the admin area." });
    // A second market with the same name gets its own id.
    expect(ok(createMarket(db, market(), who))).toBe("fulshear-farmers-market-2");
  });

  it("explains every mistake and saves nothing", () => {
    const result = createMarket(
      db,
      market({ name: "", street: "", city: "", state: "Texas", postalCode: "774", websiteUrl: "not a site", directionsUrl: "javascript:alert(1)" }),
      who,
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && Object.keys(result.errors).sort()).toEqual(
      ["city", "directionsUrl", "name", "postalCode", "state", "street", "websiteUrl"].sort(),
    );
    expect(readMarkets(db)).toEqual([]);
  });

  it("records edits, hiding and showing; an unchanged save records nothing", () => {
    const id = ok(createMarket(db, market(), who));
    const values = marketToValues(readMarket(db, id)!);
    expect(ok(updateMarket(db, id, values, who))).toEqual({ changed: false });
    expect(ok(updateMarket(db, id, { ...values, status: "draft" }, who))).toEqual({ changed: true });
    expect(readMarket(db, id)?.status).toBe("draft");
    expect(ok(updateMarket(db, id, { ...values, regularSchedule: "" }, who))).toEqual({ changed: true });
    expect(readMarket(db, id)?.regularSchedule).toBeUndefined();
    expect(marketHistory(db, id).map((r) => r.reason)).toEqual(["Shown on the site.", "Hidden from the site.", "Added in the admin area."]);
  });

  it("deletes a market only if it never had dates; its id stays taken", () => {
    const empty = ok(createMarket(db, market({ name: "Pop-up Market" }), who));
    deleteMarket(db, empty, who);
    expect(readMarket(db, empty)).toBeNull();
    expect(marketHistory(db, empty)[0].reason).toMatch(/Deleted/);
    expect(ok(createMarket(db, market({ name: "Pop-up Market" }), who))).toBe("pop-up-market-2");

    const busy = ok(createMarket(db, market(), who));
    const [dateId] = ok(addDates(db, busy, date(), who));
    deleteDate(db, dateId, who);
    expect(marketEverHadDates(db, busy)).toBe(true);
    expect(() => deleteMarket(db, busy, who)).toThrow("Hide it instead.");
  });

  it("the database itself refuses to delete a market with dates, or to rewrite history", () => {
    const id = ok(createMarket(db, market(), who));
    ok(addDates(db, id, date(), who));
    expect(() => db.prepare("DELETE FROM markets WHERE id = ?").run(id)).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare("DELETE FROM market_revisions").run()).toThrow("append-only");
    expect(() => db.prepare("UPDATE market_revisions SET reason = 'x'").run()).toThrow("append-only");
  });
});

describe("market dates", () => {
  let id: string;
  beforeEach(() => {
    id = ok(createMarket(db, market(), who));
  });

  it("adds one date, or the same day for several weeks", () => {
    expect(ok(addDates(db, id, date(), who))).toEqual(["fulshear-farmers-market-2027-01-09"]);
    const weekly = ok(addDates(db, id, date({ date: "2027-01-16", repeatWeeks: "4", note: "Weather permitting" }), who));
    expect(readEvents(db, id).map((e) => e.date)).toEqual(["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30", "2027-02-06"]);
    expect(readEvent(db, weekly[3])).toMatchObject({ date: "2027-02-06", startTime: "08:00", note: "Weather permitting", status: "scheduled" });
    const batch = marketHistory(db, id).slice(0, 4);
    expect(new Set(batch.map((r) => `${r.reason} ${r.changedAt}`))).toEqual(
      new Set([`Added in the admin area (weekly, 4 dates). ${who.now.toISOString()}`]),
    );
  });

  it("refuses bad times, past dates, too many weeks and clashes", () => {
    const bad = addDates(db, id, date({ date: "2027-01-03", startTime: "12:00", endTime: "08:00", repeatWeeks: "27", note: "x".repeat(201) }), who);
    expect(!bad.ok && bad.errors).toEqual({
      date: "Choose today or a later date.",
      endTime: "The end time must be after the start time.",
      repeatWeeks: "Choose 1 to 26 weeks.",
      note: "Keep the note to 200 characters or fewer.",
    });
    expect(addDates(db, id, date({ date: "2027-02-30" }), who).ok).toBe(false);
    ok(addDates(db, id, date({ date: "2027-01-16" }), who));
    const clash = addDates(db, id, date({ repeatWeeks: "3" }), who);
    expect(!clash.ok && clash.errors.date).toBe(
      "Fulshear Farmers Market already has a date on 2027-01-16. Edit that date instead.",
    );
    expect(readEvents(db, id)).toHaveLength(1);
  });

  it("edits and cancels a date, keeping its id", () => {
    const [dateId] = ok(addDates(db, id, date(), who));
    ok(updateDate(db, dateId, { ...date(), status: "cancelled", note: "Rained out" }, who));
    expect(readEvent(db, dateId)).toMatchObject({ status: "cancelled", note: "Rained out" });
    expect(marketHistory(db, id)[0].reason).toBe("Cancelled 2027-01-09.");
    ok(updateDate(db, dateId, { ...date(), date: "2027-01-10", status: "scheduled", note: "" }, who));
    expect(readEvent(db, dateId)).toMatchObject({ id: dateId, date: "2027-01-10", status: "scheduled" });
    expect(readEvent(db, dateId)?.note).toBeUndefined();
    expect(ok(updateDate(db, dateId, { ...date(), date: "2027-01-10" }, who))).toEqual({ changed: false });
  });

  it("a past date can be corrected but nothing moves into the past", () => {
    const [dateId] = ok(addDates(db, id, date(), who));
    const later = { ...who, today: "2027-01-20" };
    expect(ok(updateDate(db, dateId, { ...date(), note: "Sold out by 10" }, later))).toEqual({ changed: true });
    const [other] = ok(addDates(db, id, date({ date: "2027-01-30" }), later));
    const moved = updateDate(db, other, date({ date: "2027-01-12" }), later);
    expect(!moved.ok && moved.errors.date).toBe("Choose today or a later date.");
  });

  it("deletes a date, keeping its history", () => {
    const [dateId] = ok(addDates(db, id, date(), who));
    expect(deleteDate(db, dateId, who)).toBe(id);
    expect(readEvents(db, id)).toEqual([]);
    expect(marketHistory(db, id)[0]).toMatchObject({ kind: "event", recordId: dateId, reason: "Deleted 2027-01-09." });
    // Its id isn't reused for a new date on the same day.
    expect(ok(addDates(db, id, date(), who))).toEqual([`${dateId}-2`]);
  });
});

describe("Find Us", () => {
  it("lists upcoming dates at shown markets, cancelled ones included, soonest first", () => {
    const shown = ok(createMarket(db, market(), who));
    const hidden = ok(createMarket(db, market({ name: "Secret Market", status: "draft" }), who));
    ok(addDates(db, shown, date({ date: "2027-01-16", startTime: "09:00", endTime: "13:00" }), who));
    const [cancelled] = ok(addDates(db, shown, date({ date: "2027-01-09" }), who));
    ok(updateDate(db, cancelled, { ...date(), status: "cancelled" }, who));
    ok(addDates(db, hidden, date({ date: "2027-01-10" }), who));
    const events = upcomingEvents(readEvents(db), readMarkets(db).filter((m) => m.status === "published"), "2027-01-09");
    expect(events.map((e) => [e.date, e.status, e.market.name])).toEqual([
      ["2027-01-09", "cancelled", "Fulshear Farmers Market"],
      ["2027-01-16", "scheduled", "Fulshear Farmers Market"],
    ]);
    // The day after, the past date has dropped off.
    expect(upcomingEvents(readEvents(db), readMarkets(db), "2027-01-11").map((e) => e.date)).toEqual(["2027-01-16"]);
  });

  it("imports markets from the files only into an empty database", () => {
    const m = { id: "a-market", name: "A Market", address: { street: "1 St", city: "Katy", state: "TX", postalCode: "77494" } };
    const e = { id: "a-market-2027-01-09", marketId: "a-market", date: "2027-01-09", startTime: "08:00", endTime: "12:00", status: "scheduled" };
    const change = { changedBy: "import", reason: "Imported", at: "2027-01-01T00:00:00Z" };
    expect(importMarkets(db, [m], [e], change)).toEqual({ imported: true, markets: 1, events: 1 });
    expect(readMarket(db, "a-market")?.status).toBe("published");
    expect(importMarkets(db, [m], [e], change)).toEqual({ imported: false, markets: 0, events: 0 });
  });

  it("adds days across month and daylight-saving changes", () => {
    expect(addDays("2027-03-13", 7)).toBe("2027-03-20");
    expect(addDays("2027-12-25", 14)).toBe("2028-01-08");
  });
});
