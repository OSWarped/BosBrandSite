"use client";

import { type ReactNode, useState } from "react";
import { buttonClass } from "@/components/ui/primitives";
import { type Item, QTY } from "@/lib/admin/order-labels";

type Props = {
  items: Item[];
  values: Record<string, string>;
  errors: Record<string, string>;
  /** Id prefix: forms can be mounted side by side. */
  prefix: string;
  /** For a count: boxes start empty ("not counted"), and 0 is a real answer. */
  allowBlank?: boolean;
  /** A line under each item's name, e.g. its price or the jars recorded. */
  detail?: (item: Item) => ReactNode;
  onChange?: (counts: Record<string, number>) => void;
  /** The most jars on one line. */
  max?: number;
};

/** One row per size: its name, − and + buttons, and the number in between. Named qty:<sku>. */
export function JarSteppers({ items, values, errors, prefix, allowBlank, detail, onChange, max = 9999 }: Props) {
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((i) => [i.sku, values[`${QTY}${i.sku}`] ?? (allowBlank ? "" : "0")])),
  );
  const set = (sku: string, value: string) =>
    setCounts((c) => {
      const next = { ...c, [sku]: value };
      onChange?.(Object.fromEntries(Object.entries(next).map(([k, v]) => [k, Number(v) || 0])));
      return next;
    });
  const step = (sku: string, by: number) => set(sku, String(Math.max(0, Math.min(max, (Number(counts[sku]) || 0) + by))));

  return (
    <ul className="divide-y divide-cream/10 border-y border-cream/10">
      {items.map((i) => {
        const id = `${prefix}-qty-${i.sku}`;
        const error = errors[`${QTY}${i.sku}`];
        const value = counts[i.sku];
        return (
          <li key={i.sku} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <label htmlFor={id} className="min-w-0 flex-1">
              <span className="block font-semibold text-cream">{i.name}</span>
              {detail && <span className="block text-sm text-cream/75">{detail(i)}</span>}
              {error && <span className="block text-sm font-semibold text-red-soft">{error}</span>}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={buttonClass("secondary", "size-12 px-0 text-xl")}
                aria-label={`One fewer ${i.name}`}
                onClick={() => step(i.sku, -1)}
                disabled={!value || value === "0"}
              >
                −
              </button>
              <input
                id={id}
                name={`${QTY}${i.sku}`}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={value}
                placeholder={allowBlank ? "–" : undefined}
                onChange={(e) => set(i.sku, e.target.value.replace(/\D/g, "").slice(0, String(max).length))}
                aria-invalid={error ? true : undefined}
                className="h-12 w-20 rounded-xs border border-cream/40 bg-navy-soft text-center text-lg font-semibold text-cream tabular-nums placeholder:text-cream/50 focus:border-cream"
              />
              <button
                type="button"
                className={buttonClass("secondary", "size-12 px-0 text-xl")}
                aria-label={`One more ${i.name}`}
                onClick={() => step(i.sku, 1)}
              >
                +
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
