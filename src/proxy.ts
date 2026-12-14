import { NextResponse, type NextRequest } from "next/server";
import { features } from "@/config/features";
import { getRecipes } from "@/lib/content";
import { readAllProducts } from "@/lib/products";

/**
 * Returns a true HTTP 404 for unknown product and recipe slugs.
 *
 * With Cache Components, a page's own notFound() runs after the static shell
 * has started streaming, so the status would stay 200 (with noindex). Checking
 * here, before rendering begins, gives crawlers and analytics a real 404.
 * Kept fast: recipes are in memory, and products are read from their source
 * (the files, or the database) on each request, so a database change applies
 * here at once.
 *
 * Also handles the permanent QR-code links printed on jars: /p/<qrCode>
 * redirects to the product page (see `qrCode` in src/content/products.ts).
 * Keep a code working for as long as jars carrying it are in circulation.
 */
const recipes = new Set(getRecipes().map((r) => r.slug));

/** Products visitors may see (drafts only with PREVIEW_DRAFTS). */
const visibleProducts = () => readAllProducts().filter((p) => features.previewDrafts || p.status === "published");

export function proxy(request: NextRequest) {
  const [, section, slug] = request.nextUrl.pathname.split("/");
  if (section === "p") {
    const product = slug ? visibleProducts().find((p) => p.qrCode === slug)?.slug : undefined;
    if (!product) return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
    return NextResponse.redirect(new URL(`/products/${product}`, request.url), 308);
  }
  const known =
    section === "products"
      ? (s: string) => visibleProducts().some((p) => p.slug === s)
      : section === "recipes"
        ? (s: string) => recipes.has(s)
        : null;
  if (known && slug && !known(slug)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/products/:slug", "/recipes/:slug", "/p/:code"],
};
