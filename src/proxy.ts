import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { clientAddress, isAllowed, parseNetworks } from "@/lib/admin/network";
import { readAllProducts } from "@/lib/products";
import { readAllRecipes } from "@/lib/recipes";

/**
 * Returns a true HTTP 404 for unknown product and recipe slugs.
 *
 * With Cache Components, a page's own notFound() runs after the static shell
 * has started streaming, so the status would stay 200 (with noindex). Checking
 * here, before rendering begins, gives crawlers and analytics a real 404.
 * Kept fast: products and recipes are read from their source (the files, in
 * memory, or the database) on each request, so a database change applies
 * here at once.
 *
 * Also handles the permanent QR-code links printed on jars: /p/<qrCode>
 * redirects to the product page (see `qrCode` in src/content/products.ts).
 * Keep a code working for as long as jars carrying it are in circulation.
 *
 * And hides /admin (a plain 404) unless the admin area is switched on and the
 * visitor is on an allowed network (ADMIN_ALLOWED_NETWORKS). See docs/admin.md.
 */
/** Products visitors may see (drafts only with PREVIEW_DRAFTS). */
let adminNetworks: ReturnType<typeof parseNetworks> | undefined;
function adminReachable(request: NextRequest): boolean {
  if (!features.admin) return false;
  adminNetworks ??= parseNetworks(getEnv().ADMIN_ALLOWED_NETWORKS ?? "");
  const address = clientAddress(request.headers.get("x-forwarded-for"));
  return address !== null && isAllowed(adminNetworks, address);
}

const visibleProducts = () => readAllProducts().filter((p) => features.previewDrafts || p.status === "published");
const visibleRecipe = (slug: string) => readAllRecipes().some((r) => r.slug === slug && (features.previewDrafts || r.status === "published"));

export function proxy(request: NextRequest) {
  const [, section, slug] = request.nextUrl.pathname.split("/");
  if (section === "admin") {
    if (!adminReachable(request)) return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  if (section === "p") {
    const product = slug ? visibleProducts().find((p) => p.qrCode === slug)?.slug : undefined;
    if (!product) return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
    return NextResponse.redirect(new URL(`/products/${product}`, request.url), 308);
  }
  const known =
    section === "products"
      ? (s: string) => visibleProducts().some((p) => p.slug === s)
      : section === "recipes"
        ? visibleRecipe
        : null;
  if (known && slug && !known(slug)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/products/:slug", "/recipes/:slug", "/p/:code", "/admin", "/admin/:path*"],
};
