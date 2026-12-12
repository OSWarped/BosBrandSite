import "server-only";

/**
 * Feature flags for each growth phase. Set via environment variables
 * (see .env.example); changes take effect on the next build/deploy.
 *
 * Phase 1 — local launch: everything below is off by default.
 * Phase 2 — direct-to-consumer: FEATURE_COMMERCE (+ REGULATORY_CONFIRMED), shipping, pickup, accounts…
 * Phase 3 — expansion: store locator, wholesale, subscriptions, gift packages.
 *
 * Safety rule: no transactional feature can turn on unless BOTH
 * FEATURE_COMMERCE=true AND REGULATORY_CONFIRMED=true — the business must
 * confirm applicable food-sales regulations before selling online.
 */
export type Features = {
  commerce: boolean;
  shipping: boolean;
  localPickup: boolean;
  accounts: boolean;
  discountCodes: boolean;
  bundles: boolean;
  subscriptions: boolean;
  giftPackages: boolean;
  storeLocator: boolean;
  wholesale: boolean;
  /** Show `status: "draft"` content (for private preview deployments only). */
  previewDrafts: boolean;
};

type Env = Record<string, string | undefined>;

const on = (env: Env, key: string) => env[key]?.trim().toLowerCase() === "true";

export function resolveFeatures(env: Env): Features {
  const commerce = on(env, "FEATURE_COMMERCE") && on(env, "REGULATORY_CONFIRMED");
  const needsCommerce = (key: string) => commerce && on(env, key);

  return {
    commerce,
    shipping: needsCommerce("FEATURE_SHIPPING"),
    localPickup: needsCommerce("FEATURE_LOCAL_PICKUP"),
    accounts: needsCommerce("FEATURE_ACCOUNTS"),
    discountCodes: needsCommerce("FEATURE_DISCOUNT_CODES"),
    bundles: needsCommerce("FEATURE_BUNDLES"),
    subscriptions: needsCommerce("FEATURE_SUBSCRIPTIONS"),
    giftPackages: needsCommerce("FEATURE_GIFT_PACKAGES"),
    storeLocator: on(env, "FEATURE_STORE_LOCATOR"),
    wholesale: on(env, "FEATURE_WHOLESALE"),
    previewDrafts: on(env, "PREVIEW_DRAFTS"),
  };
}

export const features: Features = resolveFeatures(process.env);
