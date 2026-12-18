import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Markets and dates end to end: add a market, add weekly dates, see them
 * on Find Us (and in its event data), cancel one, delete one, hide the
 * market. It changes Find Us, so it runs with the editing tests, after the
 * others (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1 for that run).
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

// Fields by id: Next.js keeps visited pages mounted (hidden), and the add and edit forms share labels.
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
/**
 * Accessibility problems on the page. Waits for the page's own title first:
 * after an in-app link the old title can linger, then briefly go, before
 * the new one arrives.
 */
const wcag = async (page: Page, title: RegExp) => {
  await expect(page).toHaveTitle(title);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};

/** A date `days` from today in Texas, as YYYY-MM-DD. */
const inDays = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + days * 86_400_000));
const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

test("add a market and dates, cancel, delete and hide", async ({ page, request }) => {
  test.setTimeout(90_000);
  const name = `Test Market ${Date.now()}`;
  const first = inDays(10);
  const findUs = async () => (await request.get("/find-us")).text();

  await signIn(page);
  await page.getByRole("link", { name: "Markets and dates" }).click();
  await expect(page).toHaveURL(/\/admin\/markets$/);
  expect(await wcag(page, /^Markets \|/)).toEqual([]);
  await page.getByRole("link", { name: "New market" }).click();

  // Mistakes are explained and nothing is added.
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("textbox", { name: "ZIP code" }).fill("774");
  await page.getByRole("button", { name: "Add market" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Street address is required.")).toBeVisible();
  await expect(page.getByText("Enter the 5-digit ZIP code.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(name);
  expect(await wcag(page, /^New market \|/)).toEqual([]);

  await page.getByRole("textbox", { name: "Street address" }).fill("1 Main St");
  await page.getByRole("textbox", { name: "City" }).fill("Fulshear");
  await page.getByRole("textbox", { name: "ZIP code" }).fill("77441");
  await page.getByRole("textbox", { name: "Regular schedule" }).fill("Saturdays, 8 am – noon");
  await page.getByRole("button", { name: "Add market" }).click();
  await expect(status(page, "Market added.")).toBeVisible();
  // Straight on to the dates, while Find Us may still be rebuilding: the dates must still show
  // (src/lib/admin/rebuild-pages.ts makes each save wait for the earlier rebuild).

  // Four weekly dates; Find Us lists them, soonest first, with event data for search engines.
  await page.locator("#add-date-date").fill(first);
  await page.locator("#add-date-startTime").fill("08:00");
  await page.locator("#add-date-endTime").fill("12:00");
  await page.locator("#add-date-repeatWeeks").selectOption("4");
  await page.getByRole("button", { name: "Add dates" }).click();
  await expect(status(page, "4 dates added.")).toBeVisible();
  await expect(page.getByRole("table", { name: `Upcoming dates at ${name}` }).getByRole("row")).toHaveCount(5);
  expect(await wcag(page, /^Edit market \|/)).toEqual([]);
  // (Wait for a date, not the name: the market itself was listed as soon as it was added.)
  await expect.poll(async () => (await findUs()).includes(`"startDate":"${first}T08:00:00`), { timeout: 10_000 }).toBe(true);
  const html = await findUs();
  expect(html).not.toContain("Market dates coming soon");
  expect(html).toContain(`"startDate":"${first}T08:00:00`);
  expect(html).toContain(`"startDate":"${inDays(31)}T08:00:00`);

  await page.goto("/find-us");
  const list = page.getByRole("list").filter({ hasText: name }).first();
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(list.getByRole("listitem").first()).toContainText(longDate(first));
  await expect(page.getByRole("link", { name: `Directions to ${name} (opens in a new tab)` }).first()).toHaveAttribute(
    "href",
    /google\.com\/maps\/search/,
  );
  expect(await wcag(page, /^Find Us \|/)).toEqual([]);

  // A clashing date is refused.
  await page.goto("/admin/markets");
  await page.getByRole("link", { name }).click();
  await page.locator("#add-date-date").fill(inDays(17));
  await page.locator("#add-date-startTime").fill("09:00");
  await page.locator("#add-date-endTime").fill("13:00");
  await page.getByRole("button", { name: "Add dates" }).click();
  await expect(page.getByText(`${name} already has a date on ${inDays(17)}.`)).toBeVisible();

  // Cancel the first date with a note: still on Find Us, marked cancelled.
  await page.getByRole("link", { name: longDate(first), exact: false }).first().click();
  await expect(page.getByRole("heading", { name: new RegExp(name) })).toBeVisible();
  expect(await wcag(page, /^Edit market date \|/)).toEqual([]);
  await page.locator("#edit-date-status").selectOption("cancelled");
  await page.locator("#edit-date-note").fill("Rained out");
  await page.getByRole("button", { name: "Save date" }).click();
  await expect(status(page, `Saved the date ${first}.`)).toBeVisible();
  await expect.poll(async () => (await findUs()).includes("Rained out"), { timeout: 10_000 }).toBe(true);
  expect(await findUs()).toContain("EventCancelled");

  // Delete the last date (as if added by mistake).
  await page.getByRole("link", { name: longDate(inDays(31)) }).click();
  await page.getByRole("button", { name: "Delete date" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Delete this date/ }).check();
  await page.getByRole("button", { name: "Delete date" }).click();
  await expect(status(page, `Deleted the date ${inDays(31)}.`)).toBeVisible();
  await expect(page.getByRole("table", { name: `Upcoming dates at ${name}` }).getByRole("row")).toHaveCount(4);
  await expect.poll(async () => (await findUs()).includes(`"startDate":"${inDays(31)}`), { timeout: 10_000 }).toBe(false);

  // Two saves back to back: Find Us ends up with the second, and keeps it.
  const schedule = page.getByRole("textbox", { name: "Regular schedule" });
  await schedule.fill("Quick save one");
  await page.getByRole("button", { name: "Save market" }).click();
  await expect(status(page, "Saved. Find Us shows the change")).toBeVisible();
  await schedule.fill("Quick save two");
  await page.getByRole("button", { name: "Save market" }).click();
  await expect(status(page, "Saved. Find Us shows the change")).toBeVisible();
  await expect.poll(async () => (await findUs()).includes("Quick save two"), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(3000);
  const later = await findUs();
  expect(later).toContain("Quick save two");
  expect(later).not.toContain("Quick save one");

  // A market that has had dates can't be deleted, only hidden; hidden, Find Us is back to "coming soon".
  await expect(page.getByRole("heading", { name: "Delete" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Hidden" }).check();
  await page.getByRole("button", { name: "Save market" }).click();
  await expect(status(page, "Saved. Find Us shows the change")).toBeVisible();
  await expect(page.getByText("This market is hidden, so these dates aren’t on Find Us.")).toBeVisible();
  await expect.poll(async () => (await findUs()).includes(name), { timeout: 10_000 }).toBe(false);
  expect(await findUs()).toContain("Market dates coming soon");
  expect(await wcag(page, /^Edit market \|/)).toEqual([]);

  // A market that never had dates can be deleted.
  const spare = `Spare Market ${Date.now()}`;
  await page.goto("/admin/markets/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(spare);
  await page.getByRole("textbox", { name: "Street address" }).fill("2 Main St");
  await page.getByRole("textbox", { name: "City" }).fill("Katy");
  await page.getByRole("textbox", { name: "ZIP code" }).fill("77494");
  await page.getByRole("button", { name: "Add market" }).click();
  await expect(status(page, "Market added.")).toBeVisible();
  await page.getByRole("checkbox", { name: `Delete ${spare}. Its history is kept.` }).check();
  await page.getByRole("button", { name: "Delete market" }).click();
  await expect(status(page, `Deleted ${spare}.`)).toBeVisible();
  await expect(page.getByRole("link", { name: spare })).toHaveCount(0);
});
