import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * The admin area. With npm run test:e2e it is switched off, so /admin must be
 * a plain 404. npm run test:e2e:database switches it on for localhost and
 * creates an account (see scripts/e2e-database.mjs).
 */
const username = process.env.E2E_ADMIN_USERNAME;
const password = process.env.E2E_ADMIN_PASSWORD;
/** Accessibility problems on the page. Waits for the title first: after an in-app link it arrives just after the content. */
const wcag = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};
const enabled = process.env.FEATURE_ADMIN === "true" && !!username && !!password;

test.describe("admin area switched off", () => {
  test.skip(enabled, "admin is on in this run");

  test("is a plain 404", async ({ request }) => {
    for (const path of ["/admin", "/admin/login"]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(404);
    }
  });
});

test.describe("admin area", () => {
  test.skip(!enabled, "run with npm run test:e2e:database");

  test("is hidden from addresses outside the allowed networks", async ({ request }) => {
    const response = await request.get("/admin/login", { headers: { "x-forwarded-for": "203.0.113.9" } });
    expect(response.status()).toBe(404);
  });

  test("is never indexed or cached", async ({ request }) => {
    const response = await request.get("/admin/login");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.text()).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  });

  test("sends visitors who aren't signed in to the sign-in page", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  test("refuses a wrong password, then signs in, lists products and signs out", async ({ page }) => {
    await page.goto("/admin/login");
    expect(await wcag(page)).toEqual([]);
    await page.getByLabel("Username").fill(username!);
    await page.getByLabel("Password").fill(`${password}-wrong`);
    await page.getByRole("button", { name: "Sign in" }).click();
    // (Next.js adds its own, empty route announcer with role="alert".)
    await expect(page.getByRole("alert").filter({ hasText: "That username and password don’t match." })).toBeVisible();

    await page.getByLabel("Password").fill(password!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(`Signed in as ${username}`)).toBeVisible();
    await expect(page.getByRole("table", { name: "Products in the database" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: /The Original/ })).toBeVisible();
    expect(await wcag(page)).toEqual([]);

    const cookie = (await page.context().cookies()).find((c) => c.name === "bos_admin_session");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/admin" });

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });
});
