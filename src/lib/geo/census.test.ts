import { describe, expect, it } from "vitest";
import { geocodeAddress, zipOutline, zipsWithin } from "./census";

/** A fetch that answers with this JSON (or fails), and records the URL asked for. */
const fakeFetch = (reply: unknown, status = 200) => {
  const asked: URL[] = [];
  const fn = (async (url: URL) => {
    asked.push(new URL(url));
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply), { status });
  }) as unknown as typeof fetch;
  return { fn, asked };
};

const address = { line1: "9302 Charger Way", city: "Fulshear", zip: "77441" };

describe("geocodeAddress", () => {
  it("sends only the street, city, state and ZIP, and reads the first match", async () => {
    const f = fakeFetch({ result: { addressMatches: [{ coordinates: { x: -95.888, y: 29.6966 } }] } });
    expect(await geocodeAddress(address, { mode: "census", fetch: f.fn })).toEqual({ status: "found", point: { lat: 29.6966, lng: -95.888 } });
    const params = Object.fromEntries(f.asked[0].searchParams);
    expect(f.asked[0].origin).toBe("https://geocoding.geo.census.gov");
    expect(params).toEqual({ street: "9302 Charger Way", city: "Fulshear", state: "TX", zip: "77441", benchmark: "Public_AR_Current", format: "json" });
  });

  it("reports no match, and turns every failure into a result instead of throwing", async () => {
    expect(await geocodeAddress(address, { mode: "census", fetch: fakeFetch({ result: { addressMatches: [] } }).fn })).toEqual({ status: "not-found" });
    expect(await geocodeAddress(address, { mode: "census", fetch: fakeFetch({}, 500).fn })).toEqual({ status: "failed", reason: "HTTP 500" });
    expect(await geocodeAddress(address, { mode: "census", fetch: fakeFetch({ nonsense: true }).fn })).toEqual({ status: "failed", reason: "unexpected reply" });
    const timeout = Object.assign(new Error("aborted"), { name: "TimeoutError" });
    expect(await geocodeAddress(address, { mode: "census", fetch: fakeFetch(timeout).fn })).toEqual({ status: "failed", reason: "timed out" });
    expect((await geocodeAddress(address, { mode: "off" })).status).toBe("failed");
  });

  it("gives fixed answers in fake mode, for the browser tests", async () => {
    expect((await geocodeAddress({ ...address, line1: "404 Nowhere" }, { mode: "fake" })).status).toBe("not-found");
    expect((await geocodeAddress({ ...address, line1: "503 Broken" }, { mode: "fake" })).status).toBe("failed");
    expect(await geocodeAddress({ ...address, line1: "999 Far Road" }, { mode: "fake" })).toEqual({ status: "found", point: { lat: 31, lng: -97 } });
  });
});

describe("zipOutline", () => {
  it("returns a polygon rounded to 5 decimals, merges several into a multipolygon, and null for no area", async () => {
    const square = [[[-95.123456, 29.1], [-95, 29.1], [-95, 29.2], [-95.123456, 29.1]]];
    const one = await zipOutline("77441", { mode: "census", fetch: fakeFetch({ features: [{ geometry: { type: "Polygon", coordinates: square } }] }).fn });
    expect(one).toEqual({ type: "Polygon", coordinates: [[[-95.12346, 29.1], [-95, 29.1], [-95, 29.2], [-95.12346, 29.1]]] });
    const two = await zipOutline("77441", {
      mode: "census",
      fetch: fakeFetch({ features: [{ geometry: { type: "Polygon", coordinates: square } }, { geometry: { type: "MultiPolygon", coordinates: [square] } }] }).fn,
    });
    expect(two?.type).toBe("MultiPolygon");
    expect(await zipOutline("77441", { mode: "census", fetch: fakeFetch({ features: [] }).fn })).toBeNull();
  });

  it("asks for the ZIP code's area and refuses anything that isn't a ZIP code", async () => {
    const f = fakeFetch({ features: [] });
    await zipOutline("77494", { mode: "census", fetch: f.fn });
    expect(f.asked[0].searchParams.get("where")).toBe("ZCTA5='77494'");
    await expect(zipOutline("7749' OR 1=1", { mode: "census", fetch: f.fn })).rejects.toThrow("not a ZIP code");
    await expect(zipOutline("77494", { mode: "census", fetch: fakeFetch({ oops: 1 }).fn })).rejects.toThrow("unexpected reply");
    await expect(zipOutline("77494", { mode: "off" })).rejects.toThrow();
  });
});

describe("zipsWithin", () => {
  it("lists the ZIP codes near a point, sorted and without repeats", async () => {
    const f = fakeFetch({ features: ["77494", "77441", "77494", "bad"].map((ZCTA5) => ({ attributes: { ZCTA5 } })) });
    expect(await zipsWithin({ lat: 29.69, lng: -95.9 }, 10, { mode: "census", fetch: f.fn })).toEqual(["77441", "77494"]);
    expect(Object.fromEntries(f.asked[0].searchParams)).toMatchObject({ geometry: "-95.9,29.69", distance: "10", units: "esriSRUnit_StatuteMile" });
  });
});
