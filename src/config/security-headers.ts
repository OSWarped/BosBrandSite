/**
 * HTTP security headers for every response (applied in next.config.ts).
 *
 * The Content Security Policy is the "without nonces" variant from the
 * Next.js CSP guide: nonces would force every page to render per request,
 * which turns off static prerendering. It still blocks framing, plugins,
 * foreign form targets, <base> hijacking and scripts/connections to any
 * origin not listed here.
 *
 * Adding a third-party service (a map embed, a new analytics
 * tool…)? Add its origins below, or the browser will block it.
 */

type AnalyticsProvider = "none" | "vercel" | "plausible" | "ga4";

const ANALYTICS_ORIGINS: Record<AnalyticsProvider, { script: string[]; connect: string[]; img: string[] }> = {
  none: { script: [], connect: [], img: [] },
  // Served from this site under /_vercel/insights.
  vercel: { script: [], connect: [], img: [] },
  plausible: { script: ["https://plausible.io"], connect: ["https://plausible.io"], img: [] },
  ga4: {
    script: ["https://www.googletagmanager.com"],
    connect: ["https://*.google-analytics.com", "https://*.analytics.google.com", "https://www.googletagmanager.com"],
    img: ["https://*.google-analytics.com", "https://www.googletagmanager.com"],
  },
};

type CspOptions = { isDev: boolean; analytics: string | undefined; https?: boolean; stripeCheckout?: boolean };

/** Map images for the admin pin map. */
const OSM_TILES = "https://tile.openstreetmap.org";

/** Hosted Stripe Checkout: the checkout form redirects here (form-action applies to redirects after a POST). */
const STRIPE_CHECKOUT = "https://checkout.stripe.com";

export function contentSecurityPolicy({ isDev, analytics, https = false, stripeCheckout = false }: CspOptions) {
  const origins = ANALYTICS_ORIGINS[(analytics as AnalyticsProvider) ?? "none"] ?? ANALYTICS_ORIGINS.none;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline' is needed for Next.js's inline bootstrap scripts on prerendered pages.
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : []), ...origins.script],
    "style-src": ["'self'", "'unsafe-inline'"],
    // OpenStreetMap tiles: only the admin pin map (/admin/delivery) loads them.
    "img-src": ["'self'", "blob:", "data:", OSM_TILES, ...origins.img],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...origins.connect],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...(stripeCheckout ? [STRIPE_CHECKOUT] : [])],
    "frame-ancestors": ["'none'"],
    // Only on https sites: Safari applies it to http://localhost too, which breaks local testing.
    ...(https ? { "upgrade-insecure-requests": [] } : {}),
  };
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}

export function securityHeaders(env: Record<string, string | undefined>) {
  const isDev = env.NODE_ENV === "development";
  const https = Boolean(env.SITE_URL?.startsWith("https://") || env.VERCEL);
  // Same rule as resolveFeatures() (src/config/features.ts), which can't be imported here:
  // it is server-only and this file loads in next.config.ts.
  const on = (key: string) => env[key]?.trim().toLowerCase() === "true";
  const stripeCheckout = on("FEATURE_COMMERCE") && on("REGULATORY_CONFIRMED");
  return [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy({ isDev, analytics: env.NEXT_PUBLIC_ANALYTICS_PROVIDER, https, stripeCheckout }),
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // Browsers ignore this over plain http (local development). Subdomains are left alone on purpose.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
  ];
}
