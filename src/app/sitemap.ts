import type { MetadataRoute } from "next";
import { features } from "@/config/features";
import { privacyPolicy, refundPolicy, termsAndConditions } from "@/content/legal";
import { getProducts, getRecipes } from "@/lib/content";
import { seoContext } from "@/lib/seo";

/**
 * Every public, indexable page. Draft content, unapproved legal pages and
 * commerce pages (while commerce is off) are left out. No `lastModified` is
 * given: the site has no real edit dates yet, and a made-up date is worse than none.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { baseUrl } = seoContext();
  const url = (path: string) => new URL(path, baseUrl).toString();

  const pages: MetadataRoute.Sitemap = [
    { url: url("/"), priority: 1 },
    { url: url("/products"), priority: 0.9 },
    ...(await getProducts()).map((p) => ({
      url: url(`/products/${p.slug}`),
      priority: 0.9,
      images: p.images.flatMap((i) => (i.kind === "image" ? [url(i.src)] : [])),
    })),
    { url: url("/our-story"), priority: 0.7 },
    { url: url("/recipes"), priority: 0.7 },
    ...(await getRecipes()).map((r) => ({
      url: url(`/recipes/${r.slug}`),
      priority: 0.6,
      ...(r.featuredImage.kind === "image" && { images: [url(r.featuredImage.src)] }),
    })),
    { url: url("/find-us"), priority: 0.8 },
    { url: url("/faq"), priority: 0.5 },
    { url: url("/contact"), priority: 0.5 },
    ...(features.commerce ? [{ url: url("/delivery"), priority: 0.5 }] : []),
  ];

  const legal = [
    { path: "/privacy", doc: privacyPolicy, live: true },
    { path: "/terms", doc: termsAndConditions, live: true },
    { path: "/refunds", doc: refundPolicy, live: features.commerce },
  ];
  for (const { path, doc, live } of legal) {
    if (live && doc.approved) pages.push({ url: url(path), priority: 0.2 });
  }

  return pages;
}
