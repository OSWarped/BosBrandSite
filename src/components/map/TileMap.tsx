"use client";

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/primitives";
import { type Outline, outlineRings } from "@/lib/geo/distance";

/**
 * A small OpenStreetMap map: drag to move, buttons to zoom, and optionally
 * click to drop a pin. Draws a pin, a circle (miles around a point) and
 * outlines (ZIP code areas) over the map. Built in-house so no map library
 * or script from another site is loaded; only the tile images come from
 * OpenStreetMap.
 *
 * The map is decorative for assistive technology (aria-hidden): every page
 * using it says the same in text (the ZIP codes, the coordinates field).
 *
 * Tiles: https://operations.osmfoundation.org/policies/tiles/ (light use,
 * attribution shown).
 */

export type MapPoint = { lat: number; lng: number };
type Bounds = { south: number; west: number; north: number; east: number };

const TILE = 256;
/** Downtown Fulshear: where the map starts when there's nothing to show. */
export const FULSHEAR: MapPoint = { lat: 29.6927, lng: -95.8977 };
const MIN_ZOOM = 3;
const MAX_ZOOM = 19;

const project = ({ lat, lng }: MapPoint, zoom: number) => {
  const n = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};
const unproject = (x: number, y: number, zoom: number): MapPoint => {
  const n = TILE * 2 ** zoom;
  return { lng: (x / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI };
};
/** Pixels per mile at a latitude and zoom. */
const pxPerMile = (lat: number, zoom: number) => (1609.344 / (156543.03392 * Math.cos((lat * Math.PI) / 180))) * 2 ** zoom;

/** The highest zoom that shows the whole box in a map this size. */
export function zoomToFit(b: Bounds, width: number, height: number): number {
  for (let zoom = 15; zoom > MIN_ZOOM; zoom--) {
    const a = project({ lat: b.north, lng: b.west }, zoom);
    const c = project({ lat: b.south, lng: b.east }, zoom);
    if (c.x - a.x <= width * 0.9 && c.y - a.y <= height * 0.9) return zoom;
  }
  return MIN_ZOOM;
}

export type TileMapProps = {
  /** For tests: rendered as data-map. */
  name: string;
  height?: number;
  start: { center: MapPoint; zoom: number };
  pin?: MapPoint | null;
  circle?: { center: MapPoint; miles: number } | null;
  outlines?: Outline[];
  /** Click (without dragging) to drop a pin. */
  onPick?: (point: MapPoint) => void;
  /** A "Back to …" button that recenters on this point. */
  home?: { point: MapPoint; label: string } | null;
  hint?: ReactNode;
};

export function TileMap({ name, height = 320, start, pin, circle, outlines = [], onPick, home, hint }: TileMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [zoom, setZoom] = useState(start.zoom);
  const [center, setCenter] = useState<MapPoint>(start.center);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const c = project(center, zoom);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const count = 2 ** zoom;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++) {
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(count - 1, Math.floor((top + height) / TILE)); ty++) {
      const wrapped = ((tx % count) + count) % count;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    }
  }
  const at = (p: MapPoint) => {
    const q = project(p, zoom);
    return { x: q.x - left, y: q.y - top };
  };
  const marker = pin && at(pin);
  const ring = circle && { ...at(circle.center), r: circle.miles * pxPerMile(circle.center.lat, zoom) };
  const paths = outlines.map((o) =>
    outlineRings(o)
      .map((r) => `M${r.map(([lng, lat]) => {
        const p = at({ lat, lng });
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join("L")}Z`)
      .join(""),
  );

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    d.moved += Math.abs(dx) + Math.abs(dy);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
    const p = project(center, zoom);
    setCenter(unproject(p.x - dx, p.y - dy, zoom));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!onPick || !d || d.moved > 5) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onPick(unproject(left + (e.clientX - rect.left), top + (e.clientY - rect.top), zoom));
  };

  return (
    <div className="space-y-3">
      <div
        ref={box}
        aria-hidden="true"
        data-map={name}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        className={`relative touch-none select-none overflow-hidden border border-cream/30 bg-navy-soft ${onPick ? "cursor-crosshair" : "cursor-grab"}`}
        style={{ height }}
      >
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element -- map tiles are plain external images, not for next/image
          <img
            key={t.key}
            src={t.src}
            alt=""
            draggable={false}
            width={TILE}
            height={TILE}
            className="pointer-events-none absolute max-w-none"
            style={{ left: t.x, top: t.y }}
          />
        ))}
        {(paths.length > 0 || ring) && (
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            {paths.map((d, i) => (
              <path key={i} d={d} fillRule="evenodd" className="fill-navy/25 stroke-navy" strokeWidth={2} strokeLinejoin="round" />
            ))}
            {ring && <circle cx={ring.x} cy={ring.y} r={ring.r} className="fill-gold/15 stroke-gold" strokeWidth={2} strokeDasharray="6 4" />}
          </svg>
        )}
        {marker && (
          <span
            className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-full rounded-full rounded-br-none border-2 border-navy bg-red"
            style={{ left: marker.x, top: marker.y, rotate: "45deg" }}
          />
        )}
        <span className="absolute right-0 bottom-0 bg-cream/90 px-1 text-[0.7rem] text-navy">
          ©{" "}
          <a href="https://www.openstreetmap.org/copyright" className="pointer-events-auto underline" tabIndex={-1}>
            OpenStreetMap
          </a>{" "}
          contributors
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className={buttonClass("secondary")} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))} disabled={zoom >= MAX_ZOOM}>
          Zoom in
        </button>
        <button type="button" className={buttonClass("secondary")} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))} disabled={zoom <= MIN_ZOOM}>
          Zoom out
        </button>
        {home && (
          <button type="button" className={buttonClass("secondary")} onClick={() => setCenter(home.point)}>
            {home.label}
          </button>
        )}
        {hint && <span className="text-cream/75">{hint}</span>}
      </div>
    </div>
  );
}
