import "server-only";
import { z } from "zod";
import { getEnv } from "@/config/env";
import type { Geocoded, Outline, Point } from "./distance";

export type { Geocoded };

/**
 * The U.S. Census Bureau's free map services (no key, no account):
 *
 * - the geocoder turns a delivery address into a point, so checkout can check
 *   its distance. Only the street, city and ZIP code are sent: never the
 *   name, phone or email. https://geocoding.geo.census.gov/geocoder/
 * - TIGERweb gives ZIP code outlines (ZIP Code Tabulation Areas) for the
 *   delivery area map, and the ZIP codes near a point.
 *   https://tigerweb.geo.census.gov/
 *
 * GEO_LOOKUP=off makes every lookup fail (orders are then marked "distance
 * not checked"); GEO_LOOKUP=fake gives fixed answers for automated tests.
 */

export type GeoMode = "census" | "off" | "fake";
export type GeoDeps = { mode?: GeoMode; fetch?: typeof fetch; timeoutMs?: number };

const GEOCODER = "https://geocoding.geo.census.gov/geocoder/locations/address";
// Layer 1: 2020 Census ZIP Code Tabulation Areas.
const ZCTA_QUERY = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1/query";

const modeOf = (deps: GeoDeps) => deps.mode ?? getEnv().GEO_LOOKUP;

async function getJson(url: URL, deps: GeoDeps, timeoutMs: number): Promise<unknown> {
  const response = await (deps.fetch ?? fetch)(url, {
    signal: AbortSignal.timeout(deps.timeoutMs ?? timeoutMs),
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  // An outline is a few kilobytes; anything huge is not what we asked for.
  if (text.length > 2_000_000) throw new Error("response too large");
  return JSON.parse(text);
}

const reasonOf = (error: unknown) =>
  error instanceof Error ? (error.name === "TimeoutError" ? "timed out" : error.message.slice(0, 200)) : "unknown error";

// --- Address → point ----------------------------------------------------------------

const geocoderReply = z.object({
  result: z.object({
    addressMatches: z.array(z.object({ coordinates: z.object({ x: z.number(), y: z.number() }) })),
  }),
});

/** Fixed answers for tests, by house number: 404 not found, 503 lookup fails, 999 far away, anything else near Fulshear. */
function fakeGeocode(street: string): Geocoded {
  if (street.startsWith("404 ")) return { status: "not-found" };
  if (street.startsWith("503 ")) return { status: "failed", reason: "fake lookup failure" };
  if (street.startsWith("999 ")) return { status: "found", point: { lat: 31.0, lng: -97.0 } };
  return { status: "found", point: { lat: 29.6931, lng: -95.8987 } };
}

/** Looks up a Texas street address. Never throws: a failure is a result, so checkout can decide. */
export async function geocodeAddress(address: { line1: string; city: string; zip: string }, deps: GeoDeps = {}): Promise<Geocoded> {
  const mode = modeOf(deps);
  if (mode === "off") return { status: "failed", reason: "lookups switched off (GEO_LOOKUP=off)" };
  if (mode === "fake") return fakeGeocode(address.line1);
  const url = new URL(GEOCODER);
  url.search = new URLSearchParams({
    street: address.line1,
    city: address.city,
    state: "TX",
    zip: address.zip,
    benchmark: "Public_AR_Current",
    format: "json",
  }).toString();
  try {
    const parsed = geocoderReply.safeParse(await getJson(url, deps, 5000));
    if (!parsed.success) return { status: "failed", reason: "unexpected reply" };
    const match = parsed.data.result.addressMatches[0];
    if (!match) return { status: "not-found" };
    const point = { lat: match.coordinates.y, lng: match.coordinates.x };
    if (Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return { status: "failed", reason: "unexpected reply" };
    return { status: "found", point };
  } catch (error) {
    return { status: "failed", reason: reasonOf(error) };
  }
}

// --- ZIP code outlines --------------------------------------------------------------

const position = z.tuple([z.number(), z.number()]).rest(z.number());
const ring = z.array(position).min(4);
const featureCollection = z.object({
  features: z.array(
    z.object({
      geometry: z.discriminatedUnion("type", [
        z.object({ type: z.literal("Polygon"), coordinates: z.array(ring).min(1) }),
        z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(ring).min(1)).min(1) }),
      ]),
    }),
  ),
});

const round = (n: number) => Math.round(n * 1e5) / 1e5;
const cleanRing = (r: number[][]) => r.map(([lng, lat]) => [round(lng), round(lat)]);

/** A fake square outline for tests, placed by the ZIP code's last digit. */
function fakeOutline(zip: string): Outline {
  const south = 29.6 + (Number(zip) % 10) * 0.02;
  const west = -95.95;
  return {
    type: "Polygon",
    coordinates: [[[west, south], [west + 0.05, south], [west + 0.05, south + 0.04], [west, south + 0.04], [west, south]]],
  };
}

/**
 * A ZIP code's outline, simplified to about 100 m (plenty for a map of
 * the delivery area). Null if the Census has no area for it (e.g. a P.O. box
 * only ZIP). Throws if the lookup fails.
 */
export async function zipOutline(zip: string, deps: GeoDeps = {}): Promise<Outline | null> {
  if (!/^\d{5}$/.test(zip)) throw new Error("not a ZIP code");
  const mode = modeOf(deps);
  if (mode === "off") throw new Error("lookups switched off (GEO_LOOKUP=off)");
  if (mode === "fake") return zip.startsWith("0") ? null : fakeOutline(zip);
  const url = new URL(ZCTA_QUERY);
  url.search = new URLSearchParams({
    where: `ZCTA5='${zip}'`,
    outFields: "ZCTA5",
    returnGeometry: "true",
    outSR: "4326",
    maxAllowableOffset: "0.001",
    geometryPrecision: "5",
    f: "geojson",
  }).toString();
  const parsed = featureCollection.safeParse(await getJson(url, deps, 15_000));
  if (!parsed.success) throw new Error("unexpected reply");
  const polygons = parsed.data.features.flatMap((f) =>
    f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates,
  );
  if (polygons.length === 0) return null;
  const clean = polygons.map((p) => p.map(cleanRing));
  return clean.length === 1 ? { type: "Polygon", coordinates: clean[0] } : { type: "MultiPolygon", coordinates: clean };
}

const nearbyReply = z.object({ features: z.array(z.object({ attributes: z.object({ ZCTA5: z.string() }) })) });

/** The ZIP codes whose areas reach within `miles` of a point, sorted. Throws if the lookup fails. */
export async function zipsWithin(point: Point, miles: number, deps: GeoDeps = {}): Promise<string[]> {
  const mode = modeOf(deps);
  if (mode === "off") throw new Error("lookups switched off (GEO_LOOKUP=off)");
  if (mode === "fake") return ["77441", "77494"];
  const url = new URL(ZCTA_QUERY);
  url.search = new URLSearchParams({
    geometry: `${point.lng},${point.lat}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    distance: String(miles),
    units: "esriSRUnit_StatuteMile",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ZCTA5",
    returnGeometry: "false",
    f: "json",
  }).toString();
  const parsed = nearbyReply.safeParse(await getJson(url, deps, 15_000));
  if (!parsed.success) throw new Error("unexpected reply");
  return [...new Set(parsed.data.features.map((f) => f.attributes.ZCTA5).filter((z) => /^\d{5}$/.test(z)))].sort();
}
