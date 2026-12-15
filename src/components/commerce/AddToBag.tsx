"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/ui/primitives";
import { trackEvent } from "@/lib/analytics";
import { bag, useBag } from "@/lib/commerce/bag-store";
import { type CatalogItem, MAX_QUANTITY, formatCents } from "@/lib/commerce/catalog";

/** “Add to bag” for one catalog item, with a spoken confirmation. */
export function AddToBag({ item }: { item: CatalogItem }) {
  const inBag = useBag().find((l) => l.sku === item.sku)?.quantity ?? 0;
  const [message, setMessage] = useState("");
  const atLimit = inBag >= MAX_QUANTITY;

  const add = () => {
    const quantity = bag.add(item.sku);
    trackEvent({ name: "add_to_bag", props: { sku: item.sku } });
    setMessage(
      quantity >= MAX_QUANTITY
        ? `Added. You now have ${quantity}, the most we can send of one item.`
        : `Added to your bag. You have ${quantity}.`,
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="font-serif text-2xl">
        {formatCents(item.unitAmountCents)}
        <span className="ml-3 text-base text-cream/75">{item.sizeLabel}</span>
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={add} disabled={atLimit} className={buttonClass("primary")}>
          Add to bag
        </button>
        {inBag > 0 && (
          <Link href="/cart" className="underline decoration-gold/60 underline-offset-4 hover:text-gold">
            View bag ({inBag})
          </Link>
        )}
      </div>
      <p role="status" className="min-h-6 text-sm text-cream/75">
        {atLimit && !message ? `You have the maximum of ${MAX_QUANTITY} in your bag.` : message}
      </p>
    </div>
  );
}
