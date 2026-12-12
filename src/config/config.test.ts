// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";
import { resolveFeatures } from "./features";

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

  it("treats blank values as unset", () => {
    expect(parseEnv({ SITE_URL: "", CONTACT_EMAIL_PROVIDER: "" }).CONTACT_EMAIL_PROVIDER).toBe("none");
  });
});
