// @vitest-environment node
import { describe, expect, it } from "vitest";
import { availabilityLabel, formatEventDate, formatMoney, formatTime, formatTimeRange, listToSentence } from "./format";

describe("format", () => {
  it("formats calendar dates without time-zone drift", () => {
    expect(formatEventDate("2027-01-09")).toBe("Saturday, January 9");
    expect(formatEventDate("2027-01-09", { year: true })).toBe("Saturday, January 9, 2027");
  });

  it("formats times in a friendly 12-hour style", () => {
    expect(formatTime("08:00")).toBe("8 am");
    expect(formatTime("12:00")).toBe("12 pm");
    expect(formatTime("00:00")).toBe("12 am");
    expect(formatTime("13:30")).toBe("1:30 pm");
    expect(formatTimeRange("08:00", "12:00")).toBe("8 am – 12 pm");
  });

  it("formats money from cents", () => {
    expect(formatMoney({ amountCents: 1250, currency: "USD" })).toBe("$12.50");
  });

  it("joins lists the way the brand writes them (no serial comma)", () => {
    expect(listToSentence(["almonds", "cashews", "macadamias", "coconut"])).toBe(
      "almonds, cashews, macadamias and coconut",
    );
    expect(listToSentence(["almonds"])).toBe("almonds");
  });

  it("never describes an unreleased product as available", () => {
    expect(availabilityLabel["coming-soon"]).not.toMatch(/available/i);
  });
});
