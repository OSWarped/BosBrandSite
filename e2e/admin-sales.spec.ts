import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * The sales log end to end: add sales, see the year's total, download the
 * CSV, edit one and remove one. It writes to the database, so it runs with
 * the editing tests (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1),
 * on the fresh database that script creates.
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
const wcag = async (page: Page, title: RegExp) => {
  await expect(page).toHaveTitle(title);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};
const total = (page: Page) => page.locator("main dl").filter({ hasText: "Sales log" });
// The log's own line: other files add orders, which count in the total too.
const logLine = (page: Page) => total(page).locator("div").filter({ hasText: /^Sales log/ });

test("log sales, see the total, download, edit and remove", async ({ page, request }) => {
  test.setTimeout(90_000);
  const year = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric" }).format(new Date());

  // Signed out, the download is refused.
  expect((await request.get(`/admin/sales/export?year=${year}`)).status()).toBe(401);

  await signIn(page);
  await page.getByRole("main").getByRole("link", { name: "Sales", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/sales$/);
  await expect(page.getByText(`Nothing logged for ${year} yet.`)).toBeVisible();
  await expect(page.getByText(`The limit isn’t confirmed for ${year} yet`)).toBeVisible();
  expect(await wcag(page, /^Sales \|/)).toEqual([]);

  // Mistakes are explained and nothing is added.
  await page.locator("#sale-amount").fill("12,34");
  await page.getByRole("button", { name: "Add to the log" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Enter dollars and cents, e.g. 245.50.")).toBeVisible();
  await expect(page.getByText("Choose a market, or Somewhere else.")).toBeVisible();
  expect(await wcag(page, /^Sales \|/)).toEqual([]);

  // A market day, at one of the markets if there are any (another test file adds one). The date defaults to today.
  if ((await page.locator("#sale-where option").count()) > 2) await page.locator("#sale-where").selectOption({ index: 1 });
  else {
    await page.locator("#sale-where").selectOption("other");
    await page.locator("#sale-otherPlace").fill("Market stall");
  }
  await page.locator("#sale-amount").fill("245.50");
  await page.getByRole("button", { name: "Add to the log" }).click();
  await expect(status(page, /^Added .* It counts toward \d{4}’s total\.$/)).toBeVisible();
  await expect(page.locator("#sale-amount")).toHaveValue("");

  // Somewhere else, with a note.
  await page.locator("#sale-where").selectOption("other");
  await page.locator("#sale-otherPlace").fill("Private order");
  await page.locator("#sale-amount").fill("$1,000");
  await page.locator("#sale-note").fill("Office order");
  await page.getByRole("button", { name: "Add to the log" }).click();
  await expect(status(page, /^Added Private order/)).toBeVisible();
  await expect(logLine(page)).toContainText("$1,245.50");
  const row = page.getByRole("row").filter({ hasText: "Private order" });
  await expect(row).toContainText("$1,000.00");
  await expect(row).toContainText("Office order");
  expect(await wcag(page, /^Sales \|/)).toEqual([]);

  // The download.
  const csv = await page.request.get(`/admin/sales/export?year=${year}`);
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-disposition"]).toBe(`attachment; filename="bos-sales-${year}.csv"`);
  const text = await csv.text();
  expect(text).toContain('"Date","Where","Amount (USD)","Note"');
  expect(text).toContain('"Private order","1000.00","Office order"');
  expect(text).toContain('"245.50"');

  // Edit: the year's total follows.
  await row.getByRole("link").click();
  await expect(page).toHaveURL(/\/admin\/sales\/[a-f0-9]+$/);
  expect(await wcag(page, /^Edit sale \|/)).toEqual([]);
  await expect(page.locator("#edit-sale-otherPlace")).toHaveValue("Private order");
  await page.locator("#edit-sale-amount").fill("900");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/sales\?year=\d{4}&updated=1$/);
  await expect(status(page, "Saved.")).toBeVisible();
  await expect(logLine(page)).toContainText("$1,145.50");

  // Remove: needs the tick, and the history keeps what was removed.
  await page.getByRole("row").filter({ hasText: "Private order" }).getByRole("link").click();
  await expect(page).toHaveTitle(/^Edit sale \|/);
  await page.getByRole("button", { name: "Remove sale" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Remove this sale from the log/ }).check();
  await page.getByRole("button", { name: "Remove sale" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\?year=\d{4}&removed=1$/);
  await expect(status(page, "Removed from the log.")).toBeVisible();
  await expect(logLine(page)).toContainText("$245.50");
  await expect(page.getByRole("row").filter({ hasText: "Private order" })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Removed. Private order" })).toBeVisible();
});
