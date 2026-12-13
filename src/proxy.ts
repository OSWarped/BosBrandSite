import { NextResponse, type NextRequest } from "next/server";
import { getProducts, getRecipes } from "@/lib/content";

/**
 * Returns a true HTTP 404 for unknown product and recipe slugs.
 *
 * With Cache Components, a page's own notFound() runs after the static shell
 * has started streaming, so the status would stay 200 (with noindex). Checking
 * here, before rendering begins, gives crawlers and analytics a real 404.
 * Kept fast: it only compares against the in-memory content slugs.
 *
 * Also handles the permanent QR-code links printed on jars: /p/<qrCode>
 * redirects to the product page (see `qrCode` in src/content/products.ts).
 * Keep a code working for as long as jars carrying it are in circulation.
 */
const qrCodes = new Map(getProducts().flatMap((p) => (p.qrCode ? [[p.qrCode, p.slug] as const] : [])));

const known = {
  products: new Set(getProducts().map((p) => p.slug)),
  recipes: new Set(getRecipes().map((r) => r.slug)),
};

export function proxy(request: NextRequest) {
  const [, section, slug] = request.nextUrl.pathname.split("/");
  if (section === "p") {
    const product = slug ? qrCodes.get(slug) : undefined;
    if (!product) return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
    return NextResponse.redirect(new URL(`/products/${product}`, request.url), 308);
  }
  const set = known[section as keyof typeof known];
  if (set && slug && !set.has(slug)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/products/:slug", "/recipes/:slug", "/p/:code"],
};
