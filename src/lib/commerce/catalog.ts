import type { Product } from "@/content/schema";

/**
 * The online catalog and the bag's pricing rules.
 *
 * Plain functions with no server or browser dependencies, so the bag (in the
 * browser) and checkout (on the server) apply exactly the same rules. The
 * browser only ever stores SKUs and quantities: prices always come from the
 * catalog, and checkout re-prices everything on the server.
 *
 * Stripe link: each SKU is also the `lookup_key` of its Stripe Price, so the
 * same content works with Stripe test mode and live mode.
 */

export const MAX_QUANTITY = 12;
export const MAX_LINES = 20;

export type CatalogItem = {
  sku: string;
  productSlug: string;
  name: string;
  category: string;
  sizeLabel: string;
  unitAmountCents: number;
  currency: "USD";
  /** Recipe version on the label, recorded with each order. */
  recipeVersion: string;
  image?: { src: string; alt: string; width: number; height: number };
};

export type BagLine = { sku: string; quantity: number };

export type PricedLine = CatalogItem & { quantity: number; lineTotalCents: number };

export type PricedBag = {
  lines: PricedLine[];
  /** SKUs in the bag that can't be bought right now (sold out, unpriced, removed). */
  unavailable: string[];
  subtotalCents: number;
  itemCount: number;
};

/**
 * What still stands between a product and online sale. Customers must be
 * able to read the complete label information before they pay, so every
 * label field must be confirmed, along with the label and safety sign-offs.
 * Only non-TCS foods are sold online for now.
 */
export function missingForOnlineSale(product: Product): string[] {
  const missing: string[] = [];
  if (product.ingredients.status !== "verified") missing.push("ingredients");
  if (product.allergens.status !== "verified") missing.push("allergens");
  if (product.storage.status !== "verified") missing.push("storage instructions");
  if (product.tcs.status !== "verified") missing.push("TCS classification");
  else if (product.tcs.value !== "non-tcs") missing.push("TCS foods can't be sold online yet");
  if (!product.recipeVersion) missing.push("recipe version");
  if (!product.review.label) missing.push("label approval");
  if (!product.review.safety) missing.push("safety review");
  return missing;
}

/**
 * What can be bought online right now. A variant is listed only when commerce
 * is on, the product is published and set to sell online, its label
 * information is complete and approved (see missingForOnlineSale), and its
 * price is verified. Nothing is ever sold at a pending price.
 */
export function buildCatalog(products: Product[], opts: { commerceEnabled: boolean }): CatalogItem[] {
  if (!opts.commerceEnabled) return [];
  return products.flatMap((product) => {
    if (product.status !== "published" || product.availability !== "online") return [];
    if (missingForOnlineSale(product).length > 0) return [];
    const photo = product.images.find((i) => i.kind === "image");
    return product.variants.flatMap((variant) =>
      variant.price.status === "verified"
        ? [
            {
              sku: variant.sku,
              productSlug: product.slug,
              name: product.name,
              category: product.category,
              sizeLabel: variant.sizeLabel,
              unitAmountCents: variant.price.value.amountCents,
              currency: variant.price.value.currency,
              recipeVersion: product.recipeVersion!,
              ...(photo?.kind === "image" && {
                image: { src: photo.src, alt: photo.alt, width: photo.width, height: photo.height },
              }),
            },
          ]
        : [],
    );
  });
}

/**
 * Cleans a bag from untrusted storage or a request: drops malformed lines,
 * merges duplicates, clamps quantities to 1–MAX_QUANTITY and caps the line count.
 */
export function sanitizeBag(raw: unknown): BagLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { sku, quantity } = entry as Record<string, unknown>;
    if (typeof sku !== "string" || !/^[A-Z0-9][A-Z0-9-]{0,63}$/.test(sku)) continue;
    if (typeof quantity !== "number" || !Number.isFinite(quantity)) continue;
    const qty = Math.trunc(quantity);
    if (qty < 1) continue;
    if (!merged.has(sku) && merged.size >= MAX_LINES) continue;
    merged.set(sku, Math.min(MAX_QUANTITY, (merged.get(sku) ?? 0) + qty));
  }
  return [...merged].map(([sku, quantity]) => ({ sku, quantity }));
}

/** Prices a bag against the catalog. Unknown SKUs are reported, never priced. */
export function priceBag(bag: BagLine[], catalog: CatalogItem[]): PricedBag {
  const bySku = new Map(catalog.map((item) => [item.sku, item]));
  const lines: PricedLine[] = [];
  const unavailable: string[] = [];
  for (const { sku, quantity } of sanitizeBag(bag)) {
    const item = bySku.get(sku);
    if (!item) {
      unavailable.push(sku);
      continue;
    }
    lines.push({ ...item, quantity, lineTotalCents: item.unitAmountCents * quantity });
  }
  return {
    lines,
    unavailable,
    subtotalCents: lines.reduce((sum, l) => sum + l.lineTotalCents, 0),
    itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
  };
}

export const formatCents = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
