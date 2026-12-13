import "server-only";
import { z } from "zod";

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
  return { ...env, siteUrl, allowIndexing };
}

let cached: ServerEnv | undefined;

/** Validated server environment (parsed once, on first use). */
export function getEnv(): ServerEnv {
  cached ??= parseEnv(process.env);
  return cached;
}
