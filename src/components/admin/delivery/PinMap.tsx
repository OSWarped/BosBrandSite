"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/primitives";

/**
 * A small OpenStreetMap map for dropping a pickup pin: drag to move, the
 * buttons to zoom, click to place the pin. Admin only, so customers'
 * browsers never load map images. The coordinates text field beside it is
 * the keyboard and screen-reader way to set the pin.
 *
 * Tiles: https://operations.osmfoundation.org/policies/tiles/ (light use,
 * attribution shown).
 */

type Pin = { lat: number; lng: number };
const TILE = 256;
const HEIGHT = 320;
/** Downtown Fulshear: where the map starts when there's no pin. */
const START: Pin = { lat: 29.6927, lng: -95.8977 };

const project = ({ lat, lng }: Pin, zoom: number) => {
  const n = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};
const unproject = (x: number, y: number, zoom: number): Pin => {
  const n = TILE * 2 ** zoom;
  return { lng: (x / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI };
};

export function PinMap({ pin, onPin }: { pin: Pin | null; onPin: (pin: Pin) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [zoom, setZoom] = useState(pin ? 17 : 13);
  const [center, setCenter] = useState<Pin>(pin ?? START);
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
  const top = c.y - HEIGHT / 2;
  const count = 2 ** zoom;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++) {
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(count - 1, Math.floor((top + HEIGHT) / TILE)); ty++) {
      const wrapped = ((tx % count) + count) % count;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    }
  }
  const marker = pin && project(pin, zoom);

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
    if (!d || d.moved > 5) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onPin(unproject(left + (e.clientX - rect.left), top + (e.clientY - rect.top), zoom));
  };

  return (
    <div className="space-y-3">
      <div
        ref={box}
        aria-hidden="true"
        data-pin-map=""
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        className="relative cursor-crosshair touch-none select-none overflow-hidden border border-cream/30 bg-navy-soft"
        style={{ height: HEIGHT }}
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
        {marker && (
          <span
            className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-full rounded-full rounded-br-none border-2 border-navy bg-red"
            style={{ left: marker.x - left, top: marker.y - top, rotate: "45deg" }}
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
        <button type="button" className={buttonClass("secondary")} onClick={() => setZoom((z) => Math.min(19, z + 1))} disabled={zoom >= 19}>
          Zoom in
        </button>
        <button type="button" className={buttonClass("secondary")} onClick={() => setZoom((z) => Math.max(3, z - 1))} disabled={zoom <= 3}>
          Zoom out
        </button>
        {pin && (
          <button type="button" className={buttonClass("secondary")} onClick={() => setCenter(pin)}>
            Back to the pin
          </button>
        )}
        <span className="text-cream/75">Drag to move the map; click to drop the pin.</span>
      </div>
    </div>
  );
}
