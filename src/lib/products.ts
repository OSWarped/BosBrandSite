import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { e2eProduct } from "@/content/fixtures/e2e";
import { products as productFiles } from "@/content/products";
import { type Product, product as productSchema } from "@/content/schema";
import { getAppDatabase } from "@/lib/db/app-database";
import { readProducts as readDatabaseProducts } from "@/lib/db/product-store";

/**
 * The one place products are read from: src/content/products.ts
 * (PRODUCT_SOURCE=files, the default) or the database
 * (PRODUCT_SOURCE=database). Both are validated by the same schema, and
 * nothing falls back silently: if the database is missing or invalid, reads
 * fail (and /api/health reports it).
 *
 * Draft filtering happens in src/lib/content.ts.
 */
export const PRODUCTS_CACHE_TAG = "products";

// Automated commerce tests only (CONTENT_FIXTURES=e2e is refused on deployments).
const withFixtures = (items: unknown[]) =>
  getEnv().CONTENT_FIXTURES === "e2e"
    ? items.map((p) => e2eProduct(p as Parameters<typeof e2eProduct>[0]))
    : items;

/** Parsed once: the files can't change while the server runs. */
let fromFiles: Product[] | undefined;

/** Every product, drafts included, straight from the configured source (not cached). */
export function readAllProducts(): Product[] {
  if (getEnv().PRODUCT_SOURCE === "database") {
    return z.array(productSchema).parse(withFixtures(readDatabaseProducts(getAppDatabase())));
  }
  fromFiles ??= z.array(productSchema).parse(withFixtures(productFiles));
  return fromFiles;
}

/**
 * Cached for pages, which stay prerendered. Tagged so that publishing an
 * edit in /admin refreshes them with updateTag(PRODUCTS_CACHE_TAG) (see
 * src/app/admin/products/actions.ts). Other database changes (the db:*
 * commands) show within minutes.
 */
export async function loadProducts(): Promise<Product[]> {
  "use cache";
  cacheTag(PRODUCTS_CACHE_TAG);
  cacheLife("minutes");
  return readAllProducts();
}
