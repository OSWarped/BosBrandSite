import { useSyncExternalStore } from "react";
import { type BagLine, MAX_QUANTITY, sanitizeBag } from "./catalog";

/**
 * The shopping bag, kept in the visitor's browser (localStorage) and shared
 * across tabs. It holds SKUs and quantities only; prices come from the
 * catalog. Client components only.
 */

const STORAGE_KEY = "bos-bag-v1";
const EMPTY: BagLine[] = [];

let cache: BagLine[] | null = null;
const listeners = new Set<() => void>();

function read(): BagLine[] {
  if (cache) return cache;
  try {
    cache = sanitizeBag(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]"));
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(lines: BagLine[]) {
  cache = sanitizeBag(lines);
  try {
    if (cache.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Private browsing or full storage: the bag still works for this page view.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    cache = null; // changed in another tab
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const bag = {
  /** Adds to the line (capped at MAX_QUANTITY). Returns the resulting quantity. */
  add(sku: string, quantity = 1): number {
    const lines = read();
    const current = lines.find((l) => l.sku === sku)?.quantity ?? 0;
    const next = Math.min(MAX_QUANTITY, current + quantity);
    write(current ? lines.map((l) => (l.sku === sku ? { sku, quantity: next } : l)) : [...lines, { sku, quantity: next }]);
    return next;
  },
  setQuantity(sku: string, quantity: number) {
    write(read().map((l) => (l.sku === sku ? { sku, quantity } : l)));
  },
  remove(sku: string) {
    write(read().filter((l) => l.sku !== sku));
  },
  clear() {
    write([]);
  },
  /** For tests: forget the cached copy so the next read comes from storage. */
  resetCache() {
    cache = null;
  },
};

/** The current bag. Empty during server rendering and hydration, then the stored bag. */
export function useBag(): BagLine[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

const noop = () => () => {};
/** False while rendering on the server / hydrating, true once the browser has taken over. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
