// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";
import { resolveFeatures } from "./features";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

describe("feature flags", () => {
  it("is fully off by default (Phase 1)", () => {
    expect(Object.values(resolveFeatures({})).every((v) => v === false)).toBe(true);
  });

  it("requires regulatory confirmation before commerce turns on", () => {
    expect(resolveFeatures({ FEATURE_COMMERCE: "true" }).commerce).toBe(false);
    expect(resolveFeatures({ FEATURE_COMMERCE: "true", REGULATORY_CONFIRMED: "true" }).commerce).toBe(true);
  });

  it("never enables shipping or other transactional features without commerce", () => {
    const f = resolveFeatures({ FEATURE_SHIPPING: "true", FEATURE_SUBSCRIPTIONS: "true", FEATURE_ACCOUNTS: "true" });
    expect(f.shipping || f.subscriptions || f.accounts).toBe(false);

    const g = resolveFeatures({
      FEATURE_COMMERCE: "true",
      REGULATORY_CONFIRMED: "true",
      FEATURE_SHIPPING: "true",
    });
    expect(g.shipping).toBe(true);
  });

  it("treats anything other than 'true' as off", () => {
    expect(resolveFeatures({ FEATURE_WHOLESALE: "yes" }).wholesale).toBe(false);
    expect(resolveFeatures({ FEATURE_WHOLESALE: " TRUE " }).wholesale).toBe(true);
  });
});

describe("environment", () => {
  it("has safe defaults with no configuration", () => {
    const env = parseEnv({});
    expect(env.CONTACT_EMAIL_PROVIDER).toBe("none");
    expect(env.NEWSLETTER_PROVIDER).toBe("none");
    expect(env.siteUrl.href).toBe("http://localhost:3000/");
  });

  it("falls back to the Vercel production URL", () => {
    expect(parseEnv({ VERCEL_PROJECT_PRODUCTION_URL: "bos.example" }).siteUrl.href).toBe("https://bos.example/");
  });

  it("requires credentials for configured providers", () => {
    expect(() => parseEnv({ CONTACT_EMAIL_PROVIDER: "resend" })).toThrow(/RESEND_API_KEY/);
    expect(() => parseEnv({ NEWSLETTER_PROVIDER: "kit" })).toThrow(/NEWSLETTER_API_KEY/);
  });

  describe("Stripe", () => {
    const on = { FEATURE_COMMERCE: "true", REGULATORY_CONFIRMED: "true" };
    // Fake keys: shaped like Stripe's, but not real.
    const test = "sk_test_FAKE0000";
    const live = "sk_live_FAKE0000";

    it("needs a secret key only when commerce is on", () => {
      expect(parseEnv({}).stripeMode).toBeNull();
      expect(() => parseEnv(on)).toThrow(/STRIPE_SECRET_KEY: Required/);
      expect(parseEnv({ ...on, STRIPE_SECRET_KEY: test }).stripeMode).toBe("test");
    });

    it("rejects a publishable key in the secret slot", () => {
      expect(() => parseEnv({ STRIPE_SECRET_KEY: "pk_test_FAKE0000" })).toThrow(/not the publishable/);
    });

    it("keeps test keys out of production and live keys out of previews", () => {
      expect(() => parseEnv({ ...on, VERCEL_ENV: "production", STRIPE_SECRET_KEY: test })).toThrow(/live key/);
      expect(parseEnv({ ...on, VERCEL_ENV: "production", STRIPE_SECRET_KEY: live }).stripeMode).toBe("live");
      expect(() => parseEnv({ VERCEL_ENV: "preview", STRIPE_SECRET_KEY: live })).toThrow(/test key/);
    });
  });

  it("treats blank values as unset", () => {
    expect(parseEnv({ SITE_URL: "", CONTACT_EMAIL_PROVIDER: "" }).CONTACT_EMAIL_PROVIDER).toBe("none");
  });
});

describe("security headers", () => {
  it("locks the policy down to this site by default", () => {
    const csp = contentSecurityPolicy({ isDev: false, analytics: undefined });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https:\/\//);
  });

  it("allows only the configured analytics service", () => {
    const plausible = contentSecurityPolicy({ isDev: false, analytics: "plausible" });
    expect(plausible).toContain("script-src 'self' 'unsafe-inline' https://plausible.io");
    expect(plausible).not.toContain("google");
    expect(contentSecurityPolicy({ isDev: false, analytics: "ga4" })).toContain("https://www.googletagmanager.com");
  });

  it("upgrades insecure requests only on https sites", () => {
    const csp = (env: Record<string, string>) => securityHeaders(env)[0].value;
    expect(csp({ NODE_ENV: "production", SITE_URL: "https://example.com" })).toContain("upgrade-insecure-requests");
    expect(csp({ NODE_ENV: "production", VERCEL: "1" })).toContain("upgrade-insecure-requests");
    expect(csp({ NODE_ENV: "production" })).not.toContain("upgrade-insecure-requests");
  });

  it("lets the checkout form reach Stripe only when commerce is on", () => {
    const csp = (env: Record<string, string>) => securityHeaders(env)[0].value;
    expect(csp({ NODE_ENV: "production" })).not.toContain("checkout.stripe.com");
    expect(csp({ NODE_ENV: "production", FEATURE_COMMERCE: "true" })).not.toContain("checkout.stripe.com");
    expect(csp({ NODE_ENV: "production", FEATURE_COMMERCE: "true", REGULATORY_CONFIRMED: "true" })).toContain(
      "form-action 'self' https://checkout.stripe.com",
    );
  });

  it("allows eval only in development", () => {
    expect(contentSecurityPolicy({ isDev: true, analytics: "none" })).toContain("'unsafe-eval'");
  });

  it("sends the standard hardening headers", () => {
    const keys = securityHeaders({ NODE_ENV: "production" }).map((h) => h.key);
    expect(keys).toEqual(
      expect.arrayContaining(["Content-Security-Policy", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]),
    );
  });
});
