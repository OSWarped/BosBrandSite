import "server-only";
import type { Metadata } from "next";
import { getEnv } from "@/config/env";

export const SITE_NAME = "Bo’s";

/** Base URL for structured data and absolute links. */
export const seoContext = () => ({ baseUrl: getEnv().siteUrl });

type OgImage = { url: string; width: number; height: number; alt: string };

export const DEFAULT_SOCIAL_ALT = "Bo’s: Short on Ingredients. Long on Flavor. A jar of The Original Mixed Nut Butter.";

/** The site-wide card. Pages that set `openGraph` lose inherited images, so it is restated. */
const defaultImage: OgImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: DEFAULT_SOCIAL_ALT,
};

type PageMetaInput = {
  title: string;
  description: string;
  /** Route path, e.g. "/products". Becomes the canonical URL. */
  path: string;
  /**
   * Social image. Omit for the site-wide card (app/opengraph-image.tsx); pass
   * `"route"` when the route has its own opengraph-image file.
   */
  image?: OgImage | "route";
  noindex?: boolean;
};

/**
 * Per-page metadata: title, description, canonical URL and social cards.
 * Next merges `openGraph` shallowly, so every page restates the shared fields.
 */
export function pageMetadata({ title, description, path, image = defaultImage, noindex }: PageMetaInput): Metadata {
  const socialTitle = path === "/" ? title : `${title} | ${SITE_NAME}`;
  // A route's own opengraph-image file only applies when the page sets no images itself.
  const images = image === "route" ? {} : { images: [image] };
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      url: path,
      title: socialTitle,
      description,
      ...images,
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      ...images,
    },
    ...(noindex && { robots: { index: false, follow: true } }),
  };
}
