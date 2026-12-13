/**
 * HTTP security headers for every response (applied in next.config.ts).
 *
 * The Content Security Policy is the "without nonces" variant from the
 * Next.js CSP guide: nonces would force every page to render per request,
 * which turns off static prerendering. It still blocks framing, plugins,
 * foreign form targets, <base> hijacking and scripts/connections to any
 * origin not listed here.
 *
 * Adding a third-party service (a map embed, Stripe Checkout redirect, a new
 * analytics tool…)? Add its origins below, or the browser will block it.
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

type CspOptions = { isDev: boolean; analytics: string | undefined; https?: boolean };

export function contentSecurityPolicy({ isDev, analytics, https = false }: CspOptions) {
  const origins = ANALYTICS_ORIGINS[(analytics as AnalyticsProvider) ?? "none"] ?? ANALYTICS_ORIGINS.none;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-inline' is needed for Next.js's inline bootstrap scripts on prerendered pages.
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : []), ...origins.script],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", ...origins.img],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...origins.connect],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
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
  return [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy({ isDev, analytics: env.NEXT_PUBLIC_ANALYTICS_PROVIDER, https }),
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
