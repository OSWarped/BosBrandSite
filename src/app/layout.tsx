import type { Metadata, Viewport } from "next";
import { Analytics } from "@/components/analytics/Analytics";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { fontVariables } from "./fonts";
import { getEnv } from "@/config/env";
import { SITE_NAME } from "@/lib/seo";
import "./globals.css";

const env = getEnv();
const description =
  "Bo’s makes The Original Mixed Nut Butter, a blend of almonds, cashews, macadamias and coconut, in Fulshear, Texas.";

/** Site-wide defaults. Pages add their own title, description and canonical URL via `pageMetadata`. */
export const metadata: Metadata = {
  metadataBase: env.siteUrl,
  title: {
    default: "Bo’s | Short on Ingredients. Long on Flavor.",
    template: "%s | Bo’s",
  },
  description,
  applicationName: SITE_NAME,
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US" },
  twitter: { card: "summary_large_image" },
  // Staging and preview deployments stay out of search results.
  robots: env.allowIndexing ? { index: true, follow: true } : { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#071628" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only z-50 bg-navy-soft px-4 py-3 text-cream focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to main content
        </a>
        <AnnouncementBar />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
        <Analytics />
      </body>
    </html>
  );
}
