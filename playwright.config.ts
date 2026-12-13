import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "on-first-retry" },
  // `npm run test:e2e` runs the Chromium projects; `npm run test:e2e:browsers` adds
  // Safari (WebKit), Firefox and iPad. Install them once with `npx playwright install`.
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    // Playwright's WebKit on Windows occasionally crashes mid-run ("browser has been closed").
    // Real failures fail every attempt; these retries only absorb that crash.
    { name: "iphone", use: { ...devices["iPhone 14"] }, retries: 2 },
    { name: "safari", use: { ...devices["Desktop Safari"] }, retries: 2 },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "ipad", use: { ...devices["iPad (gen 7)"] }, retries: 2 },
  ],
  webServer: {
    // Tests run against a production build so they match what ships.
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    // Forms print to the server log instead of sending; generous limit for repeated test submissions.
    env: { CONTACT_EMAIL_PROVIDER: "log", NEWSLETTER_PROVIDER: "log", FORM_RATE_LIMIT: "1000" },
  },
});
