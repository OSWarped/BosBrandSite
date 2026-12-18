import "server-only";
import { z } from "zod";
import { parseNetworks } from "@/lib/admin/network";
import { resolveFeatures } from "./features";

/**
 * Server-side environment. Secrets live only here and are never imported by
 * client components (`server-only` enforces this at build time).
 * Only NEXT_PUBLIC_* variables reach the browser — never put secrets in those.
 */
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const schema = z
  .object({
    SITE_URL: optional(z.url()),
    VERCEL_PROJECT_PRODUCTION_URL: optional(z.string()),
    VERCEL_ENV: optional(z.string()),
    /** "true" keeps search engines out (staging sites). Vercel preview deployments are blocked automatically. */
    BLOCK_INDEXING: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false")),

    CONTACT_EMAIL_PROVIDER: z.preprocess(blankToUndefined, z.enum(["none", "resend", "log"]).default("none")),
    RESEND_API_KEY: optional(z.string()),
    CONTACT_TO_EMAIL: optional(z.email()),
    CONTACT_FROM_EMAIL: optional(z.string()),

    NEWSLETTER_PROVIDER: z.preprocess(
      blankToUndefined,
      z.enum(["none", "mailchimp", "klaviyo", "kit", "resend", "log"]).default("none"),
    ),
    NEWSLETTER_API_KEY: optional(z.string()),
    NEWSLETTER_LIST_ID: optional(z.string()),

    /** Max form submissions per visitor (IP) per 10 minutes, per form. */
    FORM_RATE_LIMIT: z.preprocess(blankToUndefined, z.coerce.number().int().positive().default(5)),

    /** Server-only secret (sk_… or restricted rk_…). Required when commerce is on. */
    STRIPE_SECRET_KEY: optional(
      z
        .string()
        .regex(/^(sk|rk)_(test|live)_\w+$/, "must be a Stripe secret key (sk_… or rk_…), not the publishable pk_ key"),
    ),
    /** Not needed by hosted Checkout; accepted so a copied key pair doesn't fail validation. */
    STRIPE_PUBLISHABLE_KEY: optional(z.string().regex(/^pk_(test|live)_\w+$/, "must start with pk_test_ or pk_live_")),
    /** Signing secret for the order webhook (/api/stripe/webhook). Required when commerce is on. */
    STRIPE_WEBHOOK_SECRET: optional(z.string().regex(/^whsec_\w+$/, "must start with whsec_")),
    /** "true" asks Stripe Tax to calculate sales tax at checkout (Stripe Tax must be set up first). */
    STRIPE_AUTOMATIC_TAX: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false")),

    /** "cottage" (Texas Cottage Food Law, the default) or "commercial" (needs COMMERCIAL_LICENSING_CONFIRMED). */
    REGULATORY_MODE: z.preprocess(blankToUndefined, z.enum(["cottage", "commercial"]).default("cottage")),
    /**
     * Shown to the customer after payment, as the label requires: the DSHS
     * cottage food registration number, or else the operator's address.
     * Never shown before payment. One is required when commerce is on.
     */
    DSHS_REGISTRATION_NUMBER: optional(z.string().max(60)),
    OPERATOR_LABEL_ADDRESS: optional(z.string().max(200)),
    /**
     * Gross sales this calendar year from everything except the website
     * (markets, wholesale, other direct sales), as "YEAR:DOLLARS", e.g.
     * "2027:1834.50". Counted toward the cottage food annual limit. Required
     * when commerce is on; checkout stops if the year is out of date.
     */
    OTHER_SALES_YTD: optional(z.string().regex(/^\d{4}:\d+(\.\d{1,2})?$/, "must look like 2027:1834.50")),

    /**
     * Where products come from: "files" (src/content/products.ts, the default)
     * or "database" (the SQLite file at DATABASE_PATH, filled by
     * `npm run db:import-products`). See docs/database.md.
     */
    PRODUCT_SOURCE: z.preprocess(blankToUndefined, z.enum(["files", "database"]).default("files")),
    /** Absolute path of the SQLite database, e.g. /srv/bosbrand/data/bosbrand.sqlite. */
    DATABASE_PATH: optional(z.string()),

    /**
     * Networks allowed to reach /admin (FEATURE_ADMIN=true), comma-separated
     * CIDR ranges, e.g. "192.168.20.0/24". Everyone else gets a 404.
     */
    ADMIN_ALLOWED_NETWORKS: optional(z.string()),
    /**
     * Folder for photos uploaded in /admin (absolute path, outside every
     * release), e.g. /srv/bosbrand/uploads. Without it, uploads are off and
     * /media/* is a 404. Backed up with the database.
     */
    UPLOADS_PATH: optional(z.string()),
    /**
     * Address lookups for the delivery range and ZIP outlines for the
     * delivery map: "census" (the U.S. Census Bureau's free services, the
     * default), "off" (no lookups: orders are marked "distance not checked"),
     * or "fake" (automated tests only, never on a deployment).
     */
    GEO_LOOKUP: z.preprocess(blankToUndefined, z.enum(["census", "off", "fake"]).default("census")),

    /**
     * TEST HARNESS ONLY (npm run test:e2e:commerce). Sends Stripe API calls to
     * a local fake Stripe, and swaps in test content. Refused on any
     * deployment and with live keys.
     */
    STRIPE_API_BASE: optional(z.url()),
    CONTENT_FIXTURES: optional(z.enum(["e2e"])),

    NEXT_PUBLIC_ANALYTICS_PROVIDER: z.preprocess(
      blankToUndefined,
      z.enum(["none", "vercel", "plausible", "ga4"]).default("none"),
    ),
    NEXT_PUBLIC_ANALYTICS_ID: optional(z.string()),
  })
  .superRefine((env, ctx) => {
    const requireKeys = (keys: (keyof typeof env)[], because: string) => {
      for (const key of keys) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `Required when ${because}` });
      }
    };
    if (env.CONTACT_EMAIL_PROVIDER === "resend") {
      requireKeys(["RESEND_API_KEY", "CONTACT_TO_EMAIL", "CONTACT_FROM_EMAIL"], "CONTACT_EMAIL_PROVIDER=resend");
    }
    if (env.NEWSLETTER_PROVIDER !== "none" && env.NEWSLETTER_PROVIDER !== "log") {
      requireKeys(["NEWSLETTER_API_KEY", "NEWSLETTER_LIST_ID"], `NEWSLETTER_PROVIDER=${env.NEWSLETTER_PROVIDER}`);
    }
    if (env.NEXT_PUBLIC_ANALYTICS_PROVIDER === "plausible" || env.NEXT_PUBLIC_ANALYTICS_PROVIDER === "ga4") {
      requireKeys(["NEXT_PUBLIC_ANALYTICS_ID"], `NEXT_PUBLIC_ANALYTICS_PROVIDER=${env.NEXT_PUBLIC_ANALYTICS_PROVIDER}`);
    }
  });

export type ServerEnv = z.infer<typeof schema> & {
  siteUrl: URL;
  /** False on staging/preview deployments: robots.txt disallows everything and pages are noindex. */
  allowIndexing: boolean;
  /** Which Stripe mode the secret key belongs to, if one is set. */
  stripeMode: "test" | "live" | null;
};

export function parseEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = schema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${details}\nSee .env.example.`);
  }
  const env = result.data;
  const siteUrl = new URL(
    env.SITE_URL ??
      (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  );
  const allowIndexing =
    env.BLOCK_INDEXING !== "true" && (env.VERCEL_ENV === undefined || env.VERCEL_ENV === "production");
  const stripeMode = env.STRIPE_SECRET_KEY ? (env.STRIPE_SECRET_KEY.includes("_live_") ? "live" : "test") : null;

  // Payment safety rules (they need the feature flags, so they run after parsing).
  const problems: string[] = [];
  const features = resolveFeatures(source);
  if (env.REGULATORY_MODE === "commercial" && features.regulatoryMode !== "commercial") {
    problems.push(
      "REGULATORY_MODE: commercial mode needs COMMERCIAL_LICENSING_CONFIRMED=true, set only once licensing, manufacturing and labeling requirements are met",
    );
  }
  if (source.FEATURE_SHIPPING?.trim().toLowerCase() === "true") {
    problems.push(
      features.regulatoryMode === "cottage"
        ? "FEATURE_SHIPPING: conventional shipping isn't allowed under the Texas Cottage Food Law. Use FEATURE_LOCAL_DELIVERY and FEATURE_LOCAL_PICKUP"
        : "FEATURE_SHIPPING: shipping hasn't been built yet",
    );
  }
  if (features.commerce && features.regulatoryMode === "cottage") {
    if (!env.DSHS_REGISTRATION_NUMBER && !env.OPERATOR_LABEL_ADDRESS) {
      problems.push("DSHS_REGISTRATION_NUMBER or OPERATOR_LABEL_ADDRESS: one is required when commerce is on");
    }
    // With a database, sales away from the website come from the sales log (/admin/sales).
    if (!env.OTHER_SALES_YTD && !env.DATABASE_PATH) {
      problems.push("OTHER_SALES_YTD: Required when commerce is on without a database (use YEAR:0 if none)");
    }
  }
  if (features.commerce) {
    if (!stripeMode) problems.push("STRIPE_SECRET_KEY: Required when commerce is on");
    // Paid orders must reach Bo’s: the webhook needs its secret and an email provider.
    if (!env.STRIPE_WEBHOOK_SECRET) problems.push("STRIPE_WEBHOOK_SECRET: Required when commerce is on (order notifications)");
    if (env.CONTACT_EMAIL_PROVIDER === "none") {
      problems.push("CONTACT_EMAIL_PROVIDER: must be resend (or log, for local testing) when commerce is on, so order emails are sent");
    }
    if (env.VERCEL_ENV === "production" && stripeMode === "test") {
      problems.push("STRIPE_SECRET_KEY: Production must use a live key (sk_live_…), or customers can't actually pay");
    }
  }
  if (features.admin) {
    if (!env.DATABASE_PATH) problems.push("DATABASE_PATH: Required when FEATURE_ADMIN=true (admin accounts live in the database)");
    if (!env.ADMIN_ALLOWED_NETWORKS) {
      problems.push("ADMIN_ALLOWED_NETWORKS: Required when FEATURE_ADMIN=true, e.g. 192.168.20.0/24");
    } else {
      try {
        parseNetworks(env.ADMIN_ALLOWED_NETWORKS);
      } catch (error) {
        problems.push(`ADMIN_ALLOWED_NETWORKS: ${error instanceof Error ? error.message : error}`);
      }
    }
  }
  if (env.PRODUCT_SOURCE === "database" && !env.DATABASE_PATH) {
    problems.push("DATABASE_PATH: Required when PRODUCT_SOURCE=database");
  }
  for (const key of ["STRIPE_API_BASE", "CONTENT_FIXTURES"] as const) {
    if (env[key] && (env.VERCEL_ENV || source.VERCEL || stripeMode === "live")) {
      problems.push(`${key}: for local automated tests only; never set it on a deployment or with a live key`);
    }
  }
  if (env.GEO_LOOKUP === "fake" && (env.VERCEL_ENV || source.VERCEL || stripeMode === "live")) {
    problems.push("GEO_LOOKUP: fake is for local automated tests only; never set it on a deployment or with a live key");
  }
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production" && stripeMode === "live") {
    problems.push("STRIPE_SECRET_KEY: Preview deployments must use a test key, so nobody is charged by mistake");
  }
  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}\nSee .env.example.`);
  }

  return { ...env, siteUrl, allowIndexing, stripeMode };
}

let cached: ServerEnv | undefined;

/** Validated server environment (parsed once, on first use). */
export function getEnv(): ServerEnv {
  cached ??= parseEnv(process.env);
  return cached;
}
