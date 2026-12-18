import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Stock end to end, at phone size: count the jars, record a batch, a sale
 * without an order (added to the sales log) and a jar given away; an order
 * sets jars aside when made and takes them when picked up; remove a
 * mistake. It writes to the database, so it runs with the editing tests
 * (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1). Other files leave
 * orders behind, so it starts with a count.
 */
const username = process.env.E2E_ADMIN_USERNAME!;
const password = process.env.E2E_ADMIN_PASSWORD!;

test.skip(process.env.E2E_ADMIN_EDITING !== "1", "run with npm run test:e2e:database");
test.describe.configure({ mode: "serial" });
test.use({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const wcag = async (page: Page, title: RegExp) => {
  await expect(page).toHaveTitle(title);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};
const original = (page: Page) =>
  page.getByRole("region", { name: "Jars" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: /^The Original/ }) });
const jars = (page: Page) => page.getByRole("textbox", { name: /^The Original/ });
const record = async (page: Page, link: string, heading: string) => {
  await page.goto("/admin/stock");
  await page.getByRole("navigation", { name: "Record" }).getByRole("link", { name: link }).click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
};

test("count, record batches, sales and write-offs, follow an order, and remove a mistake", async ({ page }) => {
  test.setTimeout(120_000);

  await signIn(page);
  await page.getByRole("main").getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/stock$/);
  await expect(page.getByRole("note").filter({ hasText: "Start with a count" })).toBeVisible();
  expect(await wcag(page, /^Stock \|/)).toEqual([]);

  // Count: nothing entered is explained; then 10 on the shelf.
  await record(page, "Count the jars", "Count the jars");
  await page.getByRole("button", { name: "Record the count" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Enter the jars counted for at least one size.")).toBeVisible();
  expect(await wcag(page, /^Record stock \|/)).toEqual([]);
  await jars(page).fill("10");
  await page.getByRole("button", { name: "Record the count" }).click();
  await expect(page).toHaveURL(/\/admin\/stock\?recorded=count$/);
  await expect(status(page, "Count recorded")).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Start with a count" })).toHaveCount(0);
  await expect(original(page)).toContainText("On hand10Set aside0Available10");

  // A batch of 12, with + and −.
  await record(page, "Batch made", "Batch made");
  await jars(page).fill("11");
  await page.getByRole("button", { name: /^One more The Original/ }).click();
  await expect(jars(page)).toHaveValue("12");
  await page.getByLabel("Recipe version").fill("v1");
  await page.getByRole("button", { name: "Record the batch" }).click();
  await expect(status(page, "Batch recorded.")).toBeVisible();
  await expect(original(page)).toContainText("On hand22");

  // Sold without an order, with a total for the sales log.
  await record(page, "Sold without an order", "Sold without an order");
  await jars(page).fill("5");
  await page.locator("#stock-market-where").selectOption("other");
  await page.locator("#stock-market-otherPlace").fill("Church fair");
  await page.locator("#stock-market-amount").fill("40");
  await page.getByRole("button", { name: "Record the sale" }).click();
  await expect(status(page, "Sale recorded. The total was added to the sales log.")).toBeVisible();
  await expect(original(page)).toContainText("On hand17");
  await page.goto("/admin/sales");
  await expect(page.getByRole("row").filter({ hasText: "Church fair" })).toContainText("$40.00");

  // Given away: needs a reason.
  await record(page, "Given away or damaged", "Given away or damaged");
  await jars(page).fill("1");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByText("Say what happened, e.g. Samples at the market, or Broken jar.")).toBeVisible();
  await page.getByLabel("What happened").fill("Samples");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(status(page, "Recorded.")).toBeVisible();
  await expect(original(page)).toContainText("On hand16Set aside0Available16");
  expect(await wcag(page, /^Stock \|/)).toEqual([]);

  // An order for 3: the board says there's enough; made sets them aside; picked up takes them.
  await page.goto("/admin/orders/new");
  await page.locator("#order-name").fill("Stock Test");
  await page.locator("#order-qty-BOS-ORIGINAL-4OZ").fill("3");
  await page.locator("#order-amount").fill("24");
  await page.locator('form fieldset:has(input[name="method"]) label').filter({ hasText: /^Pickup$/ }).click();
  await page.locator("#order-where").selectOption("other");
  await page.locator("#order-otherPlace").fill("At the house");
  await page.getByRole("button", { name: "Add order" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\?added=\d+$/);
  await expect(page.getByRole("region", { name: "What to make" })).toContainText("16 in stock. Enough to fill these orders.");
  await page.getByRole("button", { name: /^Made: #\d+ Stock Test$/ }).click();
  await expect(status(page, /Stock Test: made\./)).toBeVisible();
  await page.goto("/admin/stock");
  await expect(original(page)).toContainText("On hand16Set aside3Available13");
  await page.goto("/admin/orders?tab=ready");
  await page.getByRole("button", { name: /^Picked up: #\d+ Stock Test$/ }).click();
  await expect(status(page, /Stock Test: picked up\./)).toBeVisible();
  await page.goto("/admin/stock");
  await expect(original(page)).toContainText("On hand13Set aside0Available13");
  await expect(page.getByRole("region", { name: "Recent" }).getByRole("link", { name: /^Order #\d+$/ }).first()).toBeVisible();

  // Remove the sale: its jars come back and the sales log entry goes with it.
  await page.getByRole("region", { name: "Recent" }).getByRole("link", { name: "Sold without an order" }).click();
  await expect(page).toHaveURL(/\/admin\/stock\/[a-f0-9]{16}$/);
  await expect(page.getByText("Added to the sales log: $40.00.")).toBeVisible();
  expect(await wcag(page, /^Stock entry \|/)).toEqual([]);
  await page.getByRole("button", { name: "Remove entry" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Remove this entry/ }).check();
  await page.getByRole("button", { name: "Remove entry" }).click();
  await expect(page).toHaveURL(/\/admin\/stock\?removed=1$/);
  await expect(original(page)).toContainText("On hand18");
  await page.goto("/admin/sales");
  await expect(page.getByRole("row").filter({ hasText: "Church fair" })).toHaveCount(0);
});
