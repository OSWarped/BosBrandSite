"use client";

import { FULSHEAR, TileMap, zoomToFit } from "@/components/map/TileMap";
import { type Outline, boundsOf } from "@/lib/geo/distance";

/**
 * The delivery ZIP code areas on a map, for the Delivery & pickup page. The
 * list of ZIP codes beside it says the same in text. Bo’s base point and
 * range circle are never shown here (the base may be a home).
 */
export function DeliveryAreaMap({ outlines }: { outlines: Outline[] }) {
  const bounds = boundsOf(outlines);
  const start = bounds
    ? { center: { lat: (bounds.south + bounds.north) / 2, lng: (bounds.west + bounds.east) / 2 }, zoom: zoomToFit(bounds, 640, 320) }
    : { center: FULSHEAR, zoom: 11 };
  return <TileMap name="delivery-area" start={start} outlines={outlines} hint="Shaded: the ZIP code areas we deliver to." />;
}
