import { defineConfig, devices } from "@playwright/test";

/**
 * Commerce rehearsal (npm run test:e2e:commerce): the whole purchase, from
 * the bag through a fake Stripe Checkout to the order emails, against a
 * production build with online ordering switched on.
 *
 * Runs entirely locally. The site talks to e2e-commerce/fake-stripe.mjs
 * instead of Stripe and uses the clearly fake content in
 * src/content/fixtures/e2e.ts. Both switches (STRIPE_API_BASE,
 * CONTENT_FIXTURES, GEO_LOOKUP=fake) are refused on any deployment. The build goes into its
 * own folder, so it doesn't replace the normal one.
 */
const PORT = 3101;
const STRIPE_PORT = 12111;
const SITE = `http://localhost:${PORT}`;
const WEBHOOK_SECRET = "whsec_e2eFakeSecret";
const year = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()).slice(0, 4);

export default defineConfig({
  testDir: "./e2e-commerce",
  // One shared fake Stripe: run the purchase tests one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: SITE, trace: "on-first-retry" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "node e2e-commerce/fake-stripe.mjs",
      url: `http://localhost:${STRIPE_PORT}/health`,
      reuseExistingServer: false,
      env: {
        FAKE_STRIPE_PORT: String(STRIPE_PORT),
        FAKE_STRIPE_WEBHOOK_URL: `${SITE}/api/stripe/webhook`,
        FAKE_STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      },
    },
    {
      command: `npm run build && npm run start -- --port ${PORT}`,
      url: SITE,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        NEXT_DIST_DIR: ".next-commerce-e2e",
        SITE_URL: SITE,
        FEATURE_COMMERCE: "true",
        REGULATORY_CONFIRMED: "true",
        FEATURE_LOCAL_DELIVERY: "true",
        FEATURE_LOCAL_PICKUP: "true",
        FEATURE_DISCOUNT_CODES: "true",
        // Fake test-mode credentials, only ever sent to the fake Stripe.
        STRIPE_SECRET_KEY: "sk_test_e2eFakeKey",
        STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
        STRIPE_API_BASE: `http://localhost:${STRIPE_PORT}`,
        CONTENT_FIXTURES: "e2e",
        GEO_LOOKUP: "fake",
        DSHS_REGISTRATION_NUMBER: "E2E-0000",
        OTHER_SALES_YTD: `${year}:0`,
        CONTACT_EMAIL_PROVIDER: "log",
        NEWSLETTER_PROVIDER: "log",
        FORM_RATE_LIMIT: "1000",
      },
    },
  ],
});
