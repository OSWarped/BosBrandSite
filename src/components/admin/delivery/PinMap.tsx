"use client";

import { FULSHEAR, type MapPoint, TileMap } from "@/components/map/TileMap";

/** The pickup place map: click to drop the pin. The coordinates field beside it is the keyboard and screen-reader way to set it. */
export function PinMap({ pin, onPin }: { pin: MapPoint | null; onPin: (pin: MapPoint) => void }) {
  return (
    <TileMap
      name="pin"
      start={{ center: pin ?? FULSHEAR, zoom: pin ? 17 : 13 }}
      pin={pin}
      onPick={onPin}
      home={pin && { point: pin, label: "Back to the pin" }}
      hint="Drag to move the map; click to drop the pin."
    />
  );
}
