/**
 * Straight-line distances on the map. Plain functions with no server or
 * browser dependencies.
 */

export type Point = { lat: number; lng: number };

/** An address lookup's result (see src/lib/geo/census.ts). */
export type Geocoded = { status: "found"; point: Point } | { status: "not-found" } | { status: "failed"; reason: string };

const EARTH_RADIUS_MILES = 3958.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle (as the crow flies) distance in miles. */
export function milesBetween(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "3.2 miles", "1 mile", "12 miles". */
export function formatMiles(miles: number): string {
  const rounded = miles < 10 ? Math.round(miles * 10) / 10 : Math.round(miles);
  return `${rounded} ${rounded === 1 ? "mile" : "miles"}`;
}

/** A GeoJSON outline, as stored for each delivery ZIP code. */
export type Outline = { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };

/** The rings of an outline, as [lng, lat] pairs. */
export const outlineRings = (o: Outline): number[][][] => (o.type === "Polygon" ? o.coordinates : o.coordinates.flat());

/** The box around some outlines, or null if there are none. */
export function boundsOf(outlines: Outline[]): { south: number; west: number; north: number; east: number } | null {
  let b: { south: number; west: number; north: number; east: number } | null = null;
  for (const ring of outlines.flatMap(outlineRings)) {
    for (const [lng, lat] of ring) {
      b = b
        ? { south: Math.min(b.south, lat), west: Math.min(b.west, lng), north: Math.max(b.north, lat), east: Math.max(b.east, lng) }
        : { south: lat, west: lng, north: lat, east: lng };
    }
  }
  return b;
}
