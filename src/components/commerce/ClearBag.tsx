"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";
import { bag } from "@/lib/commerce/bag-store";

/**
 * On the order confirmation page: empties the bag and records the purchase
 * for analytics (once per order, even if the page is reloaded). Renders nothing.
 */
export function ClearBag({ order }: { order?: { reference: string; totalCents: number } }) {
  const reference = order?.reference;
  const totalCents = order?.totalCents;
  useEffect(() => {
    bag.clear();
    if (!reference || totalCents === undefined) return;
    const key = `bos-purchase-${reference}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage unavailable: still count it once for this page view.
    }
    trackEvent({ name: "purchase", props: { value: (totalCents / 100).toFixed(2), currency: "USD" } });
  }, [reference, totalCents]);
  return null;
}
