import type { Metadata } from "next";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { fontVariables } from "./fonts";
import "./globals.css";

// Full metadata, Open Graph and structured data arrive in Stage 7.
export const metadata: Metadata = {
  title: {
    default: "Bo’s | Short on Ingredients. Long on Flavor.",
    template: "%s | Bo’s",
  },
  description:
    "Bo’s makes The Original Mixed Nut Butter, a blend of almonds, cashews, macadamias and coconut, in Fulshear, Texas.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only z-50 bg-navy px-4 py-3 text-cream focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to main content
        </a>
        <AnnouncementBar />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
