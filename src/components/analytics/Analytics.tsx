import Script from "next/script";
import { getEnv } from "@/config/env";

/**
 * Loads the configured analytics service (NEXT_PUBLIC_ANALYTICS_PROVIDER).
 * Off by default and never loaded outside production builds, so local and
 * test traffic is not counted. Each provider also tracks client-side
 * navigations on its own. Custom events go through `trackEvent` in
 * src/lib/analytics.ts.
 *
 * Before enabling a provider: name it in the Privacy Policy. GA4 uses cookies.
 */
export function Analytics() {
  const { NEXT_PUBLIC_ANALYTICS_PROVIDER: provider, NEXT_PUBLIC_ANALYTICS_ID: id } = getEnv();
  if (process.env.NODE_ENV !== "production" || provider === "none") return null;

  switch (provider) {
    case "vercel":
      // Same script the @vercel/analytics package injects; Web Analytics must be enabled in the Vercel project.
      return (
        <>
          <Script id="vercel-analytics-queue" strategy="afterInteractive">
            {`window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};`}
          </Script>
          <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
        </>
      );

    case "plausible":
      return (
        <>
          <Script id="plausible-queue" strategy="afterInteractive">
            {`window.plausible=window.plausible||function(){(window.plausible.q=window.plausible.q||[]).push(arguments)};`}
          </Script>
          <Script src="https://plausible.io/js/script.js" data-domain={id} strategy="afterInteractive" />
        </>
      );

    case "ga4":
      return (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id ?? "")}`} strategy="afterInteractive" />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(id)});`}
          </Script>
        </>
      );
  }
}
