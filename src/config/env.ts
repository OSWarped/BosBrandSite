import "server-only";
import { z } from "zod";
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
    /** Signing secret for the order webhook (Phase 2, stage 3). */
    STRIPE_WEBHOOK_SECRET: optional(z.string().regex(/^whsec_\w+$/, "must start with whsec_")),
    /** "true" asks Stripe Tax to calculate sales tax at checkout (Stripe Tax must be set up first). */
    STRIPE_AUTOMATIC_TAX: z.preprocess(blankToUndefined, z.enum(["true", "false"]).default("false")),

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
  if (resolveFeatures(source).commerce) {
    if (!stripeMode) problems.push("STRIPE_SECRET_KEY: Required when commerce is on");
    if (env.VERCEL_ENV === "production" && stripeMode === "test") {
      problems.push("STRIPE_SECRET_KEY: Production must use a live key (sk_live_…), or customers can't actually pay");
    }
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
