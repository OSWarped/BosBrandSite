import { beforeEach, describe, expect, it } from "vitest";
import { type DB, migrate, openDatabase } from "../db/database";
import { readZipAreas, writeZipArea } from "../db/fulfillment-store";
import { OUTLINES_PER_SAVE, fetchMissingOutlines, outlineMessage } from "./zip-areas";

let db: DB;
beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
});

const square = { type: "Polygon" as const, coordinates: [[[-95.9, 29.6], [-95.8, 29.6], [-95.8, 29.7], [-95.9, 29.6]]] };
/** A fetch giving a square for 77441, nothing for 77002 and failing for 77494. */
const census = (async (url: URL) => {
  const where = new URL(url).searchParams.get("where") ?? "";
  if (where.includes("77494")) return new Response("busy", { status: 503 });
  const features = where.includes("77441") ? [{ geometry: square }] : [];
  return new Response(JSON.stringify({ features }));
}) as unknown as typeof fetch;

describe("fetchMissingOutlines", () => {
  it("stores outlines it gets, remembers ZIPs with no area, and retries failures next time", async () => {
    const r = await fetchMissingOutlines(db, ["77441", "77002", "77494"], { mode: "census", fetch: census });
    expect(r).toEqual({ fetched: ["77441"], noArea: ["77002"], failed: ["77494"], later: [] });
    expect(readZipAreas(db).map((a) => [a.zip, a.geometry?.type ?? null])).toEqual([
      ["77002", null],
      ["77441", "Polygon"],
    ]);
    expect(outlineMessage(r)).toMatch(/added for 77441.*no area for 77002.*Couldn’t fetch the map outline for 77494/);
    // Only the failed one is asked for again.
    const again = await fetchMissingOutlines(db, ["77441", "77002", "77494"], { mode: "census", fetch: census });
    expect(again).toEqual({ fetched: [], noArea: [], failed: ["77494"], later: [] });
  });

  it("fetches a limited number per save", async () => {
    const zips = Array.from({ length: OUTLINES_PER_SAVE + 3 }, (_, i) => String(77000 + i));
    const r = await fetchMissingOutlines(db, zips, { mode: "fake" });
    expect(r.fetched).toHaveLength(OUTLINES_PER_SAVE);
    expect(r.later).toHaveLength(3);
    expect(outlineMessage({ fetched: [], noArea: [], failed: [], later: [] })).toBeNull();
  });

  it("reads back only the ZIP codes asked for", () => {
    writeZipArea(db, "77441", square, "2027-01-12T00:00:00Z");
    writeZipArea(db, "77494", null, "2027-01-12T00:00:00Z");
    expect(readZipAreas(db, ["77441"])).toEqual([{ zip: "77441", geometry: square, fetchedAt: "2027-01-12T00:00:00Z" }]);
  });
});
