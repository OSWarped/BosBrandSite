import "server-only";

/**
 * Feature flags for each growth phase. Set via environment variables
 * (see .env.example); changes take effect on the next build/deploy.
 *
 * Phase 1 — local launch: everything below is off by default.
 * Phase 2 — direct-to-consumer: FEATURE_COMMERCE (+ REGULATORY_CONFIRMED), local delivery, pickup…
 * Phase 3 — expansion: store locator, wholesale, subscriptions, gift packages.
 *
 * Safety rule: no transactional feature can turn on unless BOTH
 * FEATURE_COMMERCE=true AND REGULATORY_CONFIRMED=true — the business must
 * confirm applicable food-sales regulations before selling online.
 *
 * Regulatory mode: the business operates under the Texas Cottage Food Law
 * ("cottage", the default). Orders must be personally delivered or handed
 * over in person, so conventional shipping does not exist in this mode.
 * "commercial" is reserved for licensed commercial production and needs a
 * second confirmation (see src/config/env.ts); it adds nothing yet.
 */
export type RegulatoryMode = "cottage" | "commercial";
export type Features = {
  regulatoryMode: RegulatoryMode;
  commerce: boolean;
  /** Personal delivery by Bo’s to nearby ZIP codes (never a carrier). */
  localDelivery: boolean;
  /** Scheduled in-person pickup. */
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
  /**
   * The private /admin area (sign-in, products). Needs DATABASE_PATH and
   * ADMIN_ALLOWED_NETWORKS; only reachable from those networks.
   */
  admin: boolean;
};

type Env = Record<string, string | undefined>;

const on = (env: Env, key: string) => env[key]?.trim().toLowerCase() === "true";

export function resolveFeatures(env: Env): Features {
  const commerce = on(env, "FEATURE_COMMERCE") && on(env, "REGULATORY_CONFIRMED");
  const needsCommerce = (key: string) => commerce && on(env, key);

  // Default to the restrictive mode unless commercial production is explicitly confirmed.
  const regulatoryMode: RegulatoryMode =
    env.REGULATORY_MODE?.trim() === "commercial" && on(env, "COMMERCIAL_LICENSING_CONFIRMED") ? "commercial" : "cottage";

  return {
    regulatoryMode,
    commerce,
    localDelivery: needsCommerce("FEATURE_LOCAL_DELIVERY"),
    localPickup: needsCommerce("FEATURE_LOCAL_PICKUP"),
    accounts: needsCommerce("FEATURE_ACCOUNTS"),
    discountCodes: needsCommerce("FEATURE_DISCOUNT_CODES"),
    bundles: needsCommerce("FEATURE_BUNDLES"),
    subscriptions: needsCommerce("FEATURE_SUBSCRIPTIONS"),
    giftPackages: needsCommerce("FEATURE_GIFT_PACKAGES"),
    storeLocator: on(env, "FEATURE_STORE_LOCATOR"),
    wholesale: on(env, "FEATURE_WHOLESALE"),
    previewDrafts: on(env, "PREVIEW_DRAFTS"),
    admin: on(env, "FEATURE_ADMIN"),
  };
}

export const features: Features = resolveFeatures(process.env);
