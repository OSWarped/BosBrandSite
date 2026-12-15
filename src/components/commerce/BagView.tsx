"use client";

import Image from "next/image";
import Link from "next/link";
import { useId } from "react";
import { ButtonLink } from "@/components/ui/primitives";
import { bag, useBag, useHydrated } from "@/lib/commerce/bag-store";
import { type CatalogItem, MAX_QUANTITY, formatCents, priceBag } from "@/lib/commerce/catalog";
import type { FulfillmentOptions } from "@/lib/commerce/fulfillment";
import { COTTAGE_FOOD_NOTICE } from "@/lib/regulatory";
import { CheckoutForm } from "./CheckoutForm";

const quantities = Array.from({ length: MAX_QUANTITY }, (_, i) => i + 1);

type CheckoutConfig = {
  options: FulfillmentOptions;
  testMode: boolean;
  cottage: boolean;
  /** Stripe promotion codes are accepted on the payment page. */
  discountCodes?: boolean;
};

/**
 * The bag page body. Prices come from the server-built catalog; checkout
 * re-prices everything on the server again before going to Stripe.
 */
export function BagView({ catalog, checkout }: { catalog: CatalogItem[]; checkout: CheckoutConfig }) {
  const hydrated = useHydrated();
  const stored = useBag();
  const { lines, unavailable, subtotalCents, itemCount } = priceBag(stored, catalog);
  const summaryId = useId();

  if (!hydrated) {
    return <p className="text-cream/75">Loading your bag…</p>;
  }

  if (lines.length === 0 && unavailable.length === 0) {
    return (
      <div className="border border-gold/50 bg-navy-soft px-8 py-12 text-center">
        <h2 className="font-serif text-title">Your bag is empty</h2>
        <p className="mt-3 text-cream/75">Have a look at what we make.</p>
        <ButtonLink href="/products" arrow className="mt-8">
          Shop our products
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="grid gap-12 lg:grid-cols-12">
      <section aria-labelledby="bag-items" className="lg:col-span-8">
        <h2 id="bag-items" className="sr-only">
          Items in your bag
        </h2>
        <ul className="divide-y divide-cream/15 border-y border-cream/15">
          {lines.map((line) => (
            <li key={line.sku} className="flex gap-5 py-6 sm:gap-8">
              <div className="w-20 shrink-0 self-start border border-gold/40 bg-navy-soft p-2 sm:w-28">
                {line.image && (
                  <Image src={line.image.src} alt="" width={line.image.width} height={line.image.height} sizes="112px" />
                )}
              </div>
              <div className="flex flex-1 flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="font-serif text-xl">
                    <Link href={`/products/${line.productSlug}`} className="hover:text-gold">
                      {line.name}
                    </Link>
                  </h3>
                  <p className="text-sm text-cream/75">
                    {line.category} · <span className="whitespace-nowrap">{line.sizeLabel}</span> ·{" "}
                    <span className="whitespace-nowrap">{formatCents(line.unitAmountCents)} each</span>
                  </p>
                  <p className="mt-1 text-sm">
                    <Link
                      href={`/products/${line.productSlug}#label-information`}
                      aria-label={`Ingredients, allergens and label information for ${line.name}`}
                      className="underline decoration-gold underline-offset-4 hover:text-gold"
                    >
                      Ingredients, allergens and label information
                    </Link>
                  </p>
                  <div className="mt-4 flex items-center gap-5">
                    <label className="flex items-center gap-2 text-sm">
                      <span aria-hidden="true">Quantity</span>
                      <select
                        aria-label={`Quantity for ${line.name} ${line.sizeLabel}`}
                        value={line.quantity}
                        onChange={(e) => bag.setQuantity(line.sku, Number(e.target.value))}
                        className="min-h-11 rounded-xs border border-cream/40 bg-navy-soft px-3"
                      >
                        {quantities.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => bag.remove(line.sku)}
                      aria-label={`Remove ${line.name} ${line.sizeLabel}`}
                      className="min-h-11 text-sm underline decoration-gold/60 underline-offset-4 hover:text-gold"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <p className="font-serif text-xl">{formatCents(line.lineTotalCents)}</p>
              </div>
            </li>
          ))}
        </ul>

        {unavailable.length > 0 && (
          <div role="note" className="mt-6 border-l-2 border-red bg-navy-soft px-5 py-4">
            <p className="font-semibold">
              {unavailable.length === 1 ? "One item in your bag isn’t" : "Some items in your bag aren’t"} available
              online right now.
            </p>
            <button
              type="button"
              onClick={() => unavailable.forEach((sku) => bag.remove(sku))}
              className="mt-2 min-h-11 text-sm underline decoration-gold/60 underline-offset-4 hover:text-gold"
            >
              Remove unavailable {unavailable.length === 1 ? "item" : "items"}
            </button>
          </div>
        )}

        {checkout.cottage && (
          <p role="note" className="mt-8 border-l-2 border-gold bg-navy-soft px-5 py-4 text-sm text-cream/75">
            {COTTAGE_FOOD_NOTICE}
          </p>
        )}
      </section>

      <aside aria-labelledby={summaryId} className="lg:col-span-4">
        <div className="border border-gold/50 bg-navy-soft p-6 lg:sticky lg:top-32">
          <h2 id={summaryId} className="font-serif text-title">
            Order summary
          </h2>
          <dl className="mt-6 flex items-baseline justify-between border-b border-cream/15 pb-4">
            <dt>
              Subtotal ({itemCount} {itemCount === 1 ? "item" : "items"})
            </dt>
            <dd className="font-serif text-2xl">{formatCents(subtotalCents)}</dd>
          </dl>
          <p className="mt-4 text-sm text-cream/75">Any delivery fee and sales tax are added at checkout.</p>
          {checkout.discountCodes && (
            <p className="mt-2 text-sm text-cream/75">Have a discount code? You can enter it on the payment page.</p>
          )}
          {unavailable.length > 0 ? (
            <p className="mt-6 text-sm text-cream/75">Remove unavailable items to continue to checkout.</p>
          ) : (
            <CheckoutForm lines={stored} options={checkout.options} testMode={checkout.testMode} cottage={checkout.cottage} />
          )}
        </div>
      </aside>
    </div>
  );
}
