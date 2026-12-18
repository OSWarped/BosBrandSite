import { describe, expect, it } from "vitest";
import { boundsOf, formatMiles, milesBetween } from "./distance";

describe("milesBetween", () => {
  it("measures straight-line miles", () => {
    expect(milesBetween({ lat: 29.6927, lng: -95.8977 }, { lat: 29.6927, lng: -95.8977 })).toBe(0);
    // One degree of latitude is about 69 miles.
    expect(milesBetween({ lat: 29, lng: -95.9 }, { lat: 30, lng: -95.9 })).toBeCloseTo(69.1, 1);
    // Fulshear to downtown Houston, roughly 30 miles.
    const miles = milesBetween({ lat: 29.6927, lng: -95.8977 }, { lat: 29.7604, lng: -95.3698 });
    expect(miles).toBeGreaterThan(31);
    expect(miles).toBeLessThan(33);
  });
});

describe("formatMiles", () => {
  it("rounds to a tenth below 10 miles, whole miles above", () => {
    expect(formatMiles(1)).toBe("1 mile");
    expect(formatMiles(3.24)).toBe("3.2 miles");
    expect(formatMiles(12.6)).toBe("13 miles");
  });
});

describe("boundsOf", () => {
  it("boxes every ring of every outline", () => {
    expect(boundsOf([])).toBeNull();
    expect(
      boundsOf([
        { type: "Polygon", coordinates: [[[-96, 29], [-95.5, 29], [-95.5, 29.5], [-96, 29]]] },
        { type: "MultiPolygon", coordinates: [[[[-95.9, 29.8], [-95.8, 29.8], [-95.8, 29.9], [-95.9, 29.8]]]] },
      ]),
    ).toEqual({ south: 29, west: -96, north: 29.9, east: -95.5 });
  });
});
