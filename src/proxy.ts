import { NextResponse, type NextRequest } from "next/server";
import { getProducts, getRecipes } from "@/lib/content";

/**
 * Returns a true HTTP 404 for unknown product and recipe slugs.
 *
 * With Cache Components, a page's own notFound() runs after the static shell
 * has started streaming, so the status would stay 200 (with noindex). Checking
 * here, before rendering begins, gives crawlers and analytics a real 404.
 * Kept fast: it only compares against the in-memory content slugs.
 */
const known = {
  products: new Set(getProducts().map((p) => p.slug)),
  recipes: new Set(getRecipes().map((r) => r.slug)),
};

export function proxy(request: NextRequest) {
  const [, section, slug] = request.nextUrl.pathname.split("/");
  const set = known[section as keyof typeof known];
  if (set && slug && !set.has(slug)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/products/:slug", "/recipes/:slug"],
};
