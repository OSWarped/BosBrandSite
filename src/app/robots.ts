import type { MetadataRoute } from "next";
import { getEnv } from "@/config/env";
import { seoContext } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Staging and preview deployments: keep every crawler out.
  if (!getEnv().allowIndexing) return { rules: { userAgent: "*", disallow: "/" } };

  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/cart", "/order"] },
    sitemap: new URL("/sitemap.xml", seoContext().baseUrl).toString(),
  };
}
