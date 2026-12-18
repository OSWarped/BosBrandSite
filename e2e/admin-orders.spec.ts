import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * The order board end to end, at phone size: take orders, move them along
 * one tap at a time, undo, mark paid, see them in the sales total and the
 * CSV, edit, cancel and reopen. It writes to the database, so it runs with
 * the editing tests (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1), on
 * the fresh database that script creates.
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
const card = (page: Page, name: string) => page.getByRole("article").filter({ has: page.getByRole("heading", { name: new RegExp(`^#\\d+ ${name}$`) }) });
// One-tap choices are radio buttons styled as buttons: tap the label.
const choose = (page: Page, form: string, label: string) => page.locator(`form fieldset:has(input[name="${form}"]) label`).filter({ hasText: new RegExp(`^${label}$`) }).click();
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Orders by stage" }).getByRole("link", { name: new RegExp(`^${name}`) });

test("take orders, tap them through, undo, pay, and see them in sales", async ({ page }) => {
  test.setTimeout(120_000);
  const year = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric" }).format(new Date());

  await signIn(page);
  await page.getByRole("main").getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.getByRole("heading", { name: "To make", exact: true })).toBeVisible();
  await expect(page.getByText("Nothing here.")).toBeVisible();
  expect(await wcag(page, /^Orders \|/)).toEqual([]);

  // Mistakes are explained.
  await page.getByRole("link", { name: "New order" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/new$/);
  await expect(page).toHaveTitle(/^New order \|/);
  await page.getByRole("button", { name: "Add order" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Enter the customer’s name.")).toBeVisible();
  await expect(page.getByText("Add at least one jar.")).toBeVisible();
  await expect(page.getByText("Choose pickup or delivery.")).toBeVisible();
  expect(await wcag(page, /^New order \|/)).toEqual([]);

  // A pickup, not paid yet. The price isn't confirmed, so the total is typed.
  await page.locator("#order-name").fill("Ana Test");
  await page.getByRole("button", { name: /^One more The Original/ }).click();
  await page.getByRole("button", { name: /^One more The Original/ }).click();
  await expect(page.getByRole("textbox", { name: /^The Original/ })).toHaveValue("2");
  await page.locator("#order-amount").fill("24");
  await choose(page, "method", "Pickup");
  await page.locator("#order-where").selectOption("other");
  await page.locator("#order-otherPlace").fill("At the house");
  await page.getByRole("button", { name: "Add order" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\?added=\d+$/);
  await expect(status(page, /^Added order #\d+\.$/)).toBeVisible();
  const ana = card(page, "Ana Test");
  await expect(ana).toContainText("Pickup: At the house");
  await expect(ana).toContainText("2 × The Original");
  await expect(ana).toContainText("$24.00");
  await expect(ana).toContainText("Not paid");
  await expect(page.getByRole("region", { name: "What to make" })).toContainText("2 × The Original");
  expect(await wcag(page, /^Orders \|/)).toEqual([]);

  // A delivery, paid in cash, already made.
  await page.getByRole("link", { name: "New order" }).click();
  await page.locator("#order-name").fill("Ben Test");
  await page.locator("#order-phone").fill("281-555-0100");
  await page.getByRole("button", { name: /^One more The Original/ }).click();
  await page.locator("#order-amount").fill("12.50");
  await choose(page, "method", "Delivery");
  await page.locator("#order-address").fill("1 Elm St\nFulshear, TX 77441");
  await choose(page, "paid", "Cash");
  await choose(page, "stage", "Made, ready");
  await page.getByRole("button", { name: "Add order" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\?added=\d+$/);
  await expect(card(page, "Ben Test")).toHaveCount(0);

  // Made, undo, made again.
  await page.getByRole("button", { name: /^Made: #\d+ Ana Test$/ }).click();
  await expect(status(page, /^#\d+ Ana Test: made\.Undo$/)).toBeVisible();
  await expect(ana).toHaveCount(0);
  await expect(page.getByText("Nothing here.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(status(page, /^Undone\. #\d+ Ana Test is back to to make\.$/)).toBeVisible();
  await expect(ana).toBeVisible();
  await page.getByRole("button", { name: /^Made: #\d+ Ana Test$/ }).click();
  await expect(ana).toHaveCount(0);

  // Ready: Ana waits for pickup, Ben is ready to deliver with his address and phone to hand.
  await tab(page, "Ready").click();
  await expect(page.getByRole("heading", { name: "Ready", exact: true })).toBeVisible();
  await expect(card(page, "Ana Test")).toContainText("Waiting for pickup");
  const ben = card(page, "Ben Test");
  await expect(ben).toContainText("Ready to deliver");
  await expect(ben).toContainText("1 Elm St");
  await expect(ben.getByRole("link", { name: "281-555-0100" })).toHaveAttribute("href", "tel:2815550100");
  await expect(ben).toContainText("Paid, cash");
  expect(await wcag(page, /^Orders \|/)).toEqual([]);

  // Ana pays by Venmo and picks up.
  await page.getByRole("button", { name: /^Mark paid: #\d+ Ana Test$/ }).click();
  await page.getByRole("button", { name: /^Paid by venmo: #\d+ Ana Test$/ }).click();
  await expect(status(page, /Ana Test: paid, venmo\./)).toBeVisible();
  await expect(card(page, "Ana Test")).toContainText("Paid, venmo");
  await page.getByRole("button", { name: /^Picked up: #\d+ Ana Test$/ }).click();
  await expect(status(page, /Ana Test: picked up\./)).toBeVisible();
  await expect(card(page, "Ana Test")).toHaveCount(0);

  // Ben goes out, then is delivered.
  await page.getByRole("button", { name: /^Out for delivery: #\d+ Ben Test$/ }).click();
  await expect(card(page, "Ben Test")).toHaveCount(0);
  await tab(page, "Out for delivery").click();
  await expect(page.getByRole("heading", { name: "Out for delivery", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Delivered: #\d+ Ben Test$/ }).click();
  await expect(status(page, /Ben Test: delivered\./)).toBeVisible();
  await expect(page.getByText("Nothing here.")).toBeVisible();

  await tab(page, "Done").click();
  await expect(card(page, "Ana Test")).toContainText("Picked up");
  await expect(card(page, "Ben Test")).toContainText("Delivered");
  expect(await wcag(page, /^Orders \|/)).toEqual([]);

  // Both count toward sales, by order number only in the download.
  await page.goto("/admin/sales");
  const total = page.locator("main dl").filter({ hasText: "Sales log" });
  await expect(total.locator("div").filter({ hasText: /^Orders/ })).toContainText("$36.50");
  const csv = await (await page.request.get(`/admin/sales/export?year=${year}`)).text();
  expect(csv).toMatch(/"Order #\d+","24\.00",""/);
  expect(csv).toMatch(/"Order #\d+","12\.50",""/);
  expect(csv).not.toContain("Ana");

  // The order page: history, edit, cancel (it stops counting) and reopen.
  await page.goto("/admin/orders?tab=done");
  await card(page, "Ben Test").getByRole("link").click();
  await expect(page).toHaveURL(/\/admin\/orders\/\d+$/);
  await expect(page.getByRole("heading", { name: /^#\d+ Ben Test$/ })).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("Delivered.");
  await expect(history).toContainText("Taken (Made).");
  expect(await wcag(page, /^Order \|/)).toEqual([]);
  await page.locator("#edit-order-note").fill("Leave at the side door");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(status(page, "Saved.")).toBeVisible();
  await expect(page.getByRole("region", { name: "History" })).toContainText("Edited.");

  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Cancel this order/ }).check();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\?cancelled=\d+$/);
  await expect(status(page, /^Cancelled order #\d+\. It no longer counts toward sales\.$/)).toBeVisible();
  await page.goto("/admin/sales");
  await expect(page.locator("main dl").filter({ hasText: "Sales log" }).locator("div").filter({ hasText: /^Orders/ })).toContainText("$24.00");

  await page.goto("/admin/orders?tab=done");
  await expect(card(page, "Ben Test")).toContainText("Cancelled");
  await card(page, "Ben Test").getByRole("link").click();
  await page.getByRole("button", { name: "Reopen order" }).click();
  await expect(status(page, "Reopened: delivered.")).toBeVisible();

  // The board at desktop size too.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/orders?tab=done");
  await expect(card(page, "Ben Test")).toContainText("Delivered");
  expect(await wcag(page, /^Orders \|/)).toEqual([]);
});
