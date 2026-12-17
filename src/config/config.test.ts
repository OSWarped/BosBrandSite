// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";
import { resolveFeatures } from "./features";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

describe("feature flags", () => {
  it("is fully off by default (Phase 1), in cottage food mode", () => {
    const { regulatoryMode, ...flags } = resolveFeatures({});
    expect(regulatoryMode).toBe("cottage");
    expect(Object.values(flags).every((v) => v === false)).toBe(true);
  });

  it("stays in cottage food mode unless commercial production is confirmed", () => {
    expect(resolveFeatures({ REGULATORY_MODE: "commercial" }).regulatoryMode).toBe("cottage");
    expect(resolveFeatures({ REGULATORY_MODE: "commercial", COMMERCIAL_LICENSING_CONFIRMED: "true" }).regulatoryMode).toBe(
      "commercial",
    );
  });

  it("requires regulatory confirmation before commerce turns on", () => {
    expect(resolveFeatures({ FEATURE_COMMERCE: "true" }).commerce).toBe(false);
    expect(resolveFeatures({ FEATURE_COMMERCE: "true", REGULATORY_CONFIRMED: "true" }).commerce).toBe(true);
  });

  it("never enables delivery or other transactional features without commerce", () => {
    const f = resolveFeatures({ FEATURE_LOCAL_DELIVERY: "true", FEATURE_SUBSCRIPTIONS: "true", FEATURE_ACCOUNTS: "true" });
    expect(f.localDelivery || f.subscriptions || f.accounts).toBe(false);

    const g = resolveFeatures({ FEATURE_COMMERCE: "true", REGULATORY_CONFIRMED: "true", FEATURE_LOCAL_DELIVERY: "true" });
    expect(g.localDelivery).toBe(true);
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
    const on = {
      FEATURE_COMMERCE: "true",
      REGULATORY_CONFIRMED: "true",
      DSHS_REGISTRATION_NUMBER: "TEST-0000",
      OTHER_SALES_YTD: "2027:0",
      STRIPE_WEBHOOK_SECRET: "whsec_FAKE0000",
      CONTACT_EMAIL_PROVIDER: "log",
    };
    // Fake keys: shaped like Stripe's, but not real.
    const test = "sk_test_FAKE0000";
    const live = "sk_live_FAKE0000";

    it("needs a secret key only when commerce is on", () => {
      expect(parseEnv({}).stripeMode).toBeNull();
      expect(() => parseEnv(on)).toThrow(/STRIPE_SECRET_KEY: Required/);
      expect(parseEnv({ ...on, STRIPE_SECRET_KEY: test }).stripeMode).toBe("test");
    });

    it("needs order notifications to be possible before selling", () => {
      expect(() => parseEnv({ ...on, STRIPE_WEBHOOK_SECRET: "", STRIPE_SECRET_KEY: test })).toThrow(/STRIPE_WEBHOOK_SECRET: Required/);
      expect(() => parseEnv({ ...on, CONTACT_EMAIL_PROVIDER: "none", STRIPE_SECRET_KEY: test })).toThrow(/order emails/);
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

  describe("Texas Cottage Food Law", () => {
    const on = {
      FEATURE_COMMERCE: "true",
      REGULATORY_CONFIRMED: "true",
      STRIPE_SECRET_KEY: "sk_test_FAKE0000",
      STRIPE_WEBHOOK_SECRET: "whsec_FAKE0000",
      CONTACT_EMAIL_PROVIDER: "log",
    };

    it("refuses conventional shipping", () => {
      expect(() => parseEnv({ FEATURE_SHIPPING: "true" })).toThrow(/isn't allowed under the Texas Cottage Food Law/);
    });

    it("refuses commercial mode without confirmation", () => {
      expect(() => parseEnv({ REGULATORY_MODE: "commercial" })).toThrow(/COMMERCIAL_LICENSING_CONFIRMED/);
      expect(() => parseEnv({ REGULATORY_MODE: "commercial", COMMERCIAL_LICENSING_CONFIRMED: "true" })).not.toThrow();
    });

    it("needs the label identification and other sales before selling", () => {
      expect(() => parseEnv(on)).toThrow(/DSHS_REGISTRATION_NUMBER or OPERATOR_LABEL_ADDRESS/);
      expect(() => parseEnv(on)).toThrow(/OTHER_SALES_YTD: Required/);
      expect(() => parseEnv({ ...on, OPERATOR_LABEL_ADDRESS: "x", OTHER_SALES_YTD: "2027:12.5" })).not.toThrow();
      expect(() => parseEnv({ OTHER_SALES_YTD: "12.50" })).toThrow(/2027:1834.50/);
      // With a database, the sales log in /admin/sales takes its place.
      expect(() => parseEnv({ ...on, OPERATOR_LABEL_ADDRESS: "x", DATABASE_PATH: "/tmp/x.sqlite" })).not.toThrow();
    });
  });

  it("keeps the test-harness switches off deployments and away from live keys", () => {
    expect(() => parseEnv({ CONTENT_FIXTURES: "e2e" })).not.toThrow();
    expect(() => parseEnv({ CONTENT_FIXTURES: "e2e", VERCEL_ENV: "preview" })).toThrow(/local automated tests only/);
    expect(() => parseEnv({ STRIPE_API_BASE: "http://localhost:12111", VERCEL: "1" })).toThrow(/local automated tests only/);
    expect(() => parseEnv({ STRIPE_API_BASE: "http://localhost:12111", STRIPE_SECRET_KEY: "sk_live_FAKE0000" })).toThrow(
      /local automated tests only/,
    );
  });

  it("needs a database and allowed networks before the admin area turns on", () => {
    expect(() => parseEnv({ FEATURE_ADMIN: "true" })).toThrow(/DATABASE_PATH[\s\S]*ADMIN_ALLOWED_NETWORKS/);
    expect(() => parseEnv({ FEATURE_ADMIN: "true", DATABASE_PATH: "/x.sqlite", ADMIN_ALLOWED_NETWORKS: "192.168.20/24" })).toThrow(
      /not a network in CIDR form/,
    );
    expect(() =>
      parseEnv({ FEATURE_ADMIN: "true", DATABASE_PATH: "/x.sqlite", ADMIN_ALLOWED_NETWORKS: "192.168.20.0/24, ::1/128" }),
    ).not.toThrow();
    expect(resolveFeatures({}).admin).toBe(false);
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
    // The only outside address: map images for the admin pin map.
    expect(csp.match(/https:\/\/[^\s;]+/g)).toEqual(["https://tile.openstreetmap.org"]);
    expect(csp).toContain("img-src 'self' blob: data: https://tile.openstreetmap.org");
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
