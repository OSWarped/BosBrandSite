import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Reduced motion makes scroll-reveal content fully visible for contrast checks.
test.use({ reducedMotion: "reduce" });

test.describe("homepage", () => {
  test("has no detectable WCAG A/AA violations", async ({ page }) => {
    await page.goto("/");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("leads with the tagline, the jar and both calls to action", async ({ page }) => {
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(/Short on Ingredients\.\s*Long on Flavor\./);
    await expect(page.getByRole("link", { name: "Explore Our Butters" })).toHaveAttribute("href", "/products");
    await expect(page.getByRole("link", { name: "Find Us Locally" }).first()).toHaveAttribute("href", "/find-us");
    await expect(page.locator('img[src*="the-original-4oz"]').first()).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "The Original", exact: true })).toHaveAttribute(
      "href",
      "/products/the-original",
    );
  });

  test("is short: the hero, recipes and the story, in that order", async ({ page }) => {
    await page.goto("/");
    const headings = await page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
    // "Find Your Favorite." joins them once there's more than one product to show.
    expect(headings).toEqual(["Blend It. Snack It. Bake It.", "It started with a craving."]);
    await expect(page.getByRole("link", { name: "Explore Recipes" })).toHaveAttribute("href", "/recipes");
    await expect(page.getByRole("main").getByRole("link", { name: "Our Story" })).toHaveAttribute("href", "/our-story");
    await expect(page.getByText("— Blake, Founder of Bo’s")).toBeVisible();
  });

  test("never publishes unconfirmed business facts or placeholders", async ({ page }) => {
    await page.goto("/");
    const text = await page.locator("body").innerText();

    // Draft-only values must not leak, and nothing unconfirmed is shown.
    expect(text).not.toMatch(/chia|flax/i);
    expect(text).not.toMatch(/\$\d/);
    expect(text).not.toContain("Pending:");
    expect(text).not.toMatch(/coming soon/i);
    // Unreleased flavors are not presented.
    expect(text).not.toMatch(/cinnamon|chocolate/i);
    // Brand rules.
    expect(text).not.toMatch(/[™®]/);
    expect(text).not.toMatch(/Bo[’']s Nut Butter/i);
    // No photography placeholders on the homepage.
    await expect(page.getByRole("img", { name: /Placeholder image/ })).toHaveCount(0);
  });

  test("shows the real photo of Bo", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("img", { name: /Bo, our dapple dachshund/ })).toBeVisible();
  });
});
