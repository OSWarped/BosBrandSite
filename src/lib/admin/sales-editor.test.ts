import { beforeEach, describe, expect, it } from "vitest";
import { type DB, migrate, openDatabase } from "../db/database";
import { readSalesEntries, readSalesEntry, salesHistory, salesLogCents, salesYears } from "../db/sales-store";
import { createMarket, updateMarket } from "./market-editor";
import { addSale, deleteSale, entryToValues, parseDollars, plainDollars, salesCsv, updateSale } from "./sales-editor";

const today = "2027-06-12";
const who = { username: "bo", now: new Date("2027-06-12T20:00:00Z"), today };
const ok = <T,>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};
const errors = (r: { ok: boolean; errors?: Record<string, string> }) => (r.ok ? {} : r.errors);

let db: DB;
let marketId: string;
const sale = (changes: Record<string, string> = {}) => ({ date: "2027-06-06", where: marketId, otherPlace: "", amount: "245.50", note: "", ...changes });

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
  marketId = ok(
    createMarket(
      db,
      { name: "Fulshear Farmers Market", street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441", regularSchedule: "", websiteUrl: "", directionsUrl: "", description: "", status: "published" },
      who,
    ),
  );
});

describe("parseDollars", () => {
  it("reads dollars as people type them", () => {
    expect(parseDollars("245.50")).toBe(24550);
    expect(parseDollars("245.5")).toBe(24550);
    expect(parseDollars("$1,234")).toBe(123400);
    expect(parseDollars(" $ 12,345,678.09 ")).toBe(1234567809);
    expect(parseDollars("0.07")).toBe(7);
  });

  it("refuses anything ambiguous", () => {
    for (const bad of ["", "-5", "1.234", "12,34", "1e3", "ten", "1.2.3", "$"]) expect(parseDollars(bad)).toBeNull();
  });

  it("round-trips through plainDollars", () => {
    expect(plainDollars(24550)).toBe("245.50");
    expect(plainDollars(7)).toBe("0.07");
    expect(parseDollars(plainDollars(123456789))).toBe(123456789);
  });
});

describe("the sales log", () => {
  it("adds a market sale with the market's name", () => {
    const entry = ok(addSale(db, sale(), who));
    expect(entry).toMatchObject({ date: "2027-06-06", amountCents: 24550, marketId, place: "Fulshear Farmers Market", note: "" });
    expect(readSalesEntry(db, entry.id)).toEqual(entry);
    expect(salesHistory(db)).toMatchObject([{ entryId: entry.id, reason: "Added.", changedBy: "admin:bo", removed: false }]);
  });

  it("adds a sale made somewhere else", () => {
    const entry = ok(addSale(db, sale({ where: "other", otherPlace: "  Private order ", note: "Two jars" }), who));
    expect(entry).toMatchObject({ marketId: null, place: "Private order", note: "Two jars" });
    expect(entryToValues(entry)).toMatchObject({ where: "other", otherPlace: "Private order", amount: "245.50" });
  });

  it("checks every field", () => {
    expect(errors(addSale(db, { date: "", where: "", otherPlace: "", amount: "", note: "" }, who))).toEqual({
      date: expect.any(String),
      where: expect.any(String),
      amount: expect.any(String),
    });
    expect(errors(addSale(db, sale({ date: "2027-06-13" }), who))).toHaveProperty("date", "The date can’t be in the future.");
    expect(errors(addSale(db, sale({ date: "2027-02-30" }), who))).toHaveProperty("date");
    expect(errors(addSale(db, sale({ date: "2019-12-31" }), who))).toHaveProperty("date");
    expect(errors(addSale(db, sale({ amount: "0" }), who))).toHaveProperty("amount", "Enter an amount above $0.");
    expect(errors(addSale(db, sale({ amount: "-20" }), who))).toHaveProperty("amount");
    expect(errors(addSale(db, sale({ amount: "150000.01" }), who))).toHaveProperty("amount");
    expect(errors(addSale(db, sale({ where: "no-such-market" }), who))).toHaveProperty("where");
    expect(errors(addSale(db, sale({ where: "other" }), who))).toHaveProperty("otherPlace");
    expect(errors(addSale(db, sale({ note: "x".repeat(301) }), who))).toHaveProperty("note");
    expect(readSalesEntries(db, 2027)).toEqual([]);
  });

  it("totals a calendar year, Texas dates, newest first", () => {
    ok(addSale(db, sale({ date: "2026-12-31", amount: "100" }), who));
    ok(addSale(db, sale({ date: "2027-01-01", amount: "10.25" }), who));
    ok(addSale(db, sale({ date: "2027-06-12", amount: "0.75" }), who));
    expect(salesLogCents(db, 2026)).toBe(10000);
    expect(salesLogCents(db, 2027)).toBe(1100);
    expect(salesLogCents(db, 2028)).toBe(0);
    expect(readSalesEntries(db, 2027).map((e) => e.date)).toEqual(["2027-06-12", "2027-01-01"]);
    expect(salesYears(db)).toEqual([2027, 2026]);
  });

  it("edits an entry, recording only real changes", () => {
    const entry = ok(addSale(db, sale(), who));
    expect(ok(updateSale(db, entry.id, entryToValues(entry), who)).changed).toBe(false);
    const edited = ok(updateSale(db, entry.id, { ...entryToValues(entry), amount: "250", note: "Corrected" }, who));
    expect(edited).toMatchObject({ changed: true, entry: { amountCents: 25000, note: "Corrected" } });
    expect(salesLogCents(db, 2027)).toBe(25000);
    expect(salesHistory(db, { entryId: entry.id }).map((r) => r.reason)).toEqual(["Edited.", "Added."]);
    expect(errors(updateSale(db, "nope", entryToValues(entry), who))).toHaveProperty("form");
  });

  it("keeps an entry's market name when the market is renamed, until it's edited", () => {
    const entry = ok(addSale(db, sale(), who));
    const m = { name: "Fulshear Market Days", street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441", regularSchedule: "", websiteUrl: "", directionsUrl: "", description: "", status: "published" };
    ok(updateMarket(db, marketId, m, who));
    expect(readSalesEntry(db, entry.id)?.place).toBe("Fulshear Farmers Market");
    expect(ok(updateSale(db, entry.id, { ...entryToValues(entry), note: "x" }, who)).entry.place).toBe("Fulshear Market Days");
  });

  it("removes an entry, keeping its history", () => {
    const entry = ok(addSale(db, sale(), who));
    deleteSale(db, entry.id, who);
    expect(readSalesEntry(db, entry.id)).toBeNull();
    expect(salesLogCents(db, 2027)).toBe(0);
    const [removal] = salesHistory(db);
    expect(removal).toMatchObject({ reason: "Removed.", removed: true, entry: { amountCents: 24550 } });
    expect(() => deleteSale(db, entry.id, who)).toThrow();
    expect(() => db.prepare("DELETE FROM sales_revisions").run()).toThrow(/append-only/);
    expect(() => db.prepare("UPDATE sales_revisions SET reason = 'x'").run()).toThrow(/append-only/);
  });

  it("refuses bad rows in the database itself", () => {
    const insert = db.prepare("INSERT INTO sales_entries (id, sale_date, amount_cents, place, updated_at) VALUES (?, ?, ?, ?, 'now')");
    expect(() => insert.run("a1b2c3", "2027-06-06", 0, "x")).toThrow();
    expect(() => insert.run("a1b2c4", "June 6", 100, "x")).toThrow();
    expect(() => insert.run("a1b2c5", "2027-06-06", 100, "")).toThrow();
  });
});

describe("salesCsv", () => {
  it("lists the year oldest first, quoting every cell and defusing formulas", () => {
    const a = ok(addSale(db, sale({ date: "2027-06-06", note: 'Said "hi", left' }), who));
    const b = ok(addSale(db, sale({ date: "2027-05-01", where: "other", otherPlace: "=HYPERLINK(1)", amount: "12" }), who));
    expect(salesCsv([a, b])).toBe(
      [
        '"Date","Where","Amount (USD)","Note"',
        `"2027-05-01","'=HYPERLINK(1)","12.00",""`,
        '"2027-06-06","Fulshear Farmers Market","245.50","Said ""hi"", left"',
        "",
      ].join("\r\n"),
    );
  });
});
