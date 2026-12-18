import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Delivery and pickup settings end to end: fill in the settings (with the
 * delivery range on the map and suggested ZIP codes), add a
 * pickup place with a pin and a pickup date, see what customers could
 * choose, then cancel the pickup. Selling online is off in this run, so the
 * page's preview is what's checked (the purchase rehearsal covers checkout).
 * It writes to the database, so it runs with the editing tests
 * (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1).
 */
const username = process.env.E2E_ADMIN_USERNAME!;
const password = process.env.E2E_ADMIN_PASSWORD!;

test.skip(process.env.E2E_ADMIN_EDITING !== "1", "run with npm run test:e2e:database");
test.describe.configure({ mode: "serial" });
test.use({ reducedMotion: "reduce" });

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

// Fields by id: Next.js keeps visited pages mounted (hidden), and forms share labels.
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const wcag = async (page: Page, title: RegExp) => {
  await expect(page).toHaveTitle(title);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};
const inDays = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + days * 86_400_000));
const longDate = (days: number) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${inDays(days)}T12:00:00Z`));
const preview = (page: Page) => page.getByRole("region", { name: "What customers can choose now" });

test("settings, a pickup place with a pin, a pickup, and cancelling it", async ({ page }) => {
  test.setTimeout(90_000);
  // The pin map works without its images; don't load them from OpenStreetMap in tests.
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  const name = `Test Pickup ${Date.now()}`;

  await signIn(page);
  await page.getByRole("main").getByRole("link", { name: "Delivery and pickup" }).click();
  await expect(page).toHaveURL(/\/admin\/delivery$/);
  await expect(preview(page)).toContainText("Not confirmed yet: order deadline, delivery days, ZIP codes");
  await expect(page.getByText("Online ordering is off, so customers don’t see any of this yet.")).toBeVisible();
  expect(await wcag(page, /^Delivery and pickup \|/)).toEqual([]);

  // Mistakes are explained.
  await page.locator("#settings-zipCodes").fill("77441, 7744");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("“7744” isn’t a 5-digit ZIP code.")).toBeVisible();

  // Every day, orders until 11:59 pm the day before, skipping the day after tomorrow.
  await page.locator("#settings-cutoff").fill("23:59");
  for (const day of ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]) {
    await page.getByRole("checkbox", { name: day, exact: true }).check();
  }
  await page.getByRole("checkbox", { name: "Offer local delivery" }).check();
  // The range: click the map for the base, type the miles, and take the
  // suggested ZIP codes (GEO_LOOKUP=fake suggests 77441 and 77494).
  await page.locator(`[data-map="range"]`).click();
  await expect(page.locator("#settings-rangeBase")).toHaveValue(/^29\.\d+, -95\.\d+$/);
  await page.locator("#settings-rangeMiles").fill("15");
  await page.getByRole("button", { name: "Suggest ZIP codes in range" }).click();
  await expect(page.getByText("2 ZIP code area(s) reach into the range: 77441, 77494.")).toBeVisible();
  await page.getByRole("button", { name: "Use these ZIP codes" }).click();
  await expect(page.locator("#settings-zipCodes")).toHaveValue("77441, 77494");
  await page.locator("#settings-areaDescription").fill("Test Town");
  await page.locator("#settings-fee").fill("5");
  await page.locator("#settings-minimum").fill("0");
  await page.locator("#settings-skipDates").fill(inDays(2));
  await page.getByRole("checkbox", { name: "Offer pickup" }).check();
  await page.locator("#settings-missedPickupNote").fill("Test missed pickup note.");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(status(page, "Saved. The site uses the new settings straight away. Map outlines added for 77441, 77494.")).toBeVisible();
  // Both outlines and the range circle are drawn.
  await expect(page.locator(`[data-map="range"] path`)).toHaveCount(2);
  await expect(page.locator(`[data-map="range"] circle`)).toHaveCount(1);
  await expect(preview(page)).toContainText("2 ZIP codes within 15 miles");
  await expect(preview(page)).not.toContainText("Not confirmed yet");
  await expect(preview(page)).toContainText(longDate(1));
  await expect(preview(page)).not.toContainText(longDate(2));
  await expect(preview(page)).toContainText("Orders close at 11:59 pm the day before.");
  expect(await wcag(page, /^Delivery and pickup \|/)).toEqual([]);

  // A new place: the address needs the public-place tick.
  await page.getByRole("link", { name: "New pickup place" }).click();
  await expect(page).toHaveTitle(/^New pickup place \|/);
  await page.locator("#place-name").fill(name);
  await page.locator("#place-details").fill("By the gate, look for the navy tent");
  await page.locator("#place-street").fill("1 Main St");
  await page.locator("#place-city").fill("Fulshear");
  await page.locator("#place-postalCode").fill("77441");
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Tick the box to confirm this is a public place")).toBeVisible();
  expect(await wcag(page, /^New pickup place \|/)).toEqual([]);

  // Drop the pin by clicking the map: it fills in the coordinates.
  await page.locator(`[data-map="pin"]`).click();
  await expect(page.locator("#place-pin")).toHaveValue(/^29\.\d+, -95\.\d+$/);
  await page.getByRole("checkbox", { name: /This is a public place/ }).check();
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(page).toHaveURL(/\/admin\/delivery\/places\/test-pickup-\d+\?created=1$/);
  await expect(status(page, "Place added. Now add its pickup dates below.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in Maps" })).toHaveAttribute("href", /query=29\.\d+%2C-95\.\d+$/);

  // A pickup in three days.
  await page.locator("#add-pickup-date").fill(inDays(3));
  await page.locator("#add-pickup-startTime").fill("09:00");
  await page.locator("#add-pickup-endTime").fill("11:00");
  await page.getByRole("button", { name: "Add pickup" }).click();
  await expect(status(page, "Pickup added.")).toBeVisible();
  const row = page.getByRole("table", { name: `Upcoming pickups at ${name}` }).getByRole("row").filter({ hasText: longDate(3) });
  await expect(row).toContainText("9 am – 11 am");
  expect(await wcag(page, /^Pickup place \|/)).toEqual([]);

  await page.getByRole("link", { name: "Delivery and pickup" }).first().click();
  await expect(page).toHaveURL(/\/admin\/delivery$/);
  await expect(preview(page)).toContainText(`${longDate(3)}, 9 am – 11 am, ${name}`);

  // Cancel it: no longer offered.
  await page.getByRole("link", { name }).click();
  await expect(page).toHaveTitle(/^Pickup place \|/);
  await page.getByRole("table", { name: `Upcoming pickups at ${name}` }).getByRole("link", { name: longDate(3) }).click();
  await expect(page).toHaveTitle(/^Edit pickup \|/);
  await expect(page.getByText("Anyone who already ordered for this pickup")).toBeVisible();
  expect(await wcag(page, /^Edit pickup \|/)).toEqual([]);
  await page.locator("#edit-pickup-status").selectOption("cancelled");
  await page.getByRole("button", { name: "Save pickup" }).click();
  await expect(page).toHaveURL(/\/admin\/delivery\/places\/test-pickup-\d+\?updated=/);
  await expect(page.getByRole("table", { name: `Upcoming pickups at ${name}` }).getByRole("row").filter({ hasText: longDate(3) })).toContainText(
    "Cancelled",
  );
  await page.getByRole("link", { name: "Delivery and pickup" }).first().click();
  await expect(page).toHaveURL(/\/admin\/delivery$/);
  await expect(preview(page)).not.toContainText(name);
});
