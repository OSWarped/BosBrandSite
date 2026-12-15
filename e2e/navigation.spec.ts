import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("site shell", () => {
  test("shows the announcement, official wordmark and footer", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("complementary", { name: "Announcements" })).toContainText(
      "Made in Texas. Find us at local farmers markets.",
    );
    await expect(page.getByRole("link", { name: "Bo’s home" }).first()).toBeVisible();
    await expect(page.locator('header img[src="/branding/08_Master_Wordmark_Cream.svg"]').first()).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("Short on Ingredients. Long on Flavor.");
  });

  test("skip link moves focus to main content", async ({ page, browserName }) => {
    await page.goto("/");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    if (browserName === "webkit") {
      // Safari only tabs to links with Option+Tab, which Playwright's WebKit can't send on every platform.
      await skip.focus();
    } else {
      await page.keyboard.press("Tab");
    }
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });

  test("does not show a shopping bag while commerce is disabled", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Shopping bag" })).toHaveCount(0);
  });
});

test.describe("desktop navigation", () => {
  test.skip(({ isMobile }) => isMobile, "desktop only");

  test("lists all primary pages and marks the current one", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main", exact: true });
    for (const label of ["Home", "Our Products", "Our Story", "Recipes", "Find Us", "Contact"]) {
      await expect(nav.getByRole("link", { name: label })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  });
});

test.describe("mobile navigation", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile only");

  test("opens as an accessible modal and closes with Escape", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open menu" });
    await toggle.click();

    const dialog = page.getByRole("dialog", { name: "Site menu" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Our Story" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open menu" })).toHaveAttribute("aria-expanded", "true");
    // Let the open transition finish so contrast is measured on final colors.
    await page.waitForFunction(() => document.querySelector("dialog")?.getAnimations({ subtree: true }).every((a) => a.playState === "finished"));

    const results = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test("closes after choosing a link", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Home", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});
