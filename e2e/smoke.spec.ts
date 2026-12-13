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

  test("leads with the tagline and both calls to action", async ({ page }) => {
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(/Short on Ingredients\.\s*Long on Flavor\./);
    await expect(page.getByRole("link", { name: "Meet The Original" })).toHaveAttribute(
      "href",
      "/products/the-original",
    );
    await expect(page.getByRole("link", { name: "Find Us Locally" }).first()).toHaveAttribute("href", "/find-us");
    await expect(page.locator('img[src*="the-original-4oz"]').first()).toBeVisible();
  });

  test("includes every section from the brief, in order", async ({ page }) => {
    await page.goto("/");
    const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
    const expected = [
      "Four signature ingredients",
      "The Original",
      "Simple by design.",
      "Meet Bo.",
      "Ways to enjoy The Original.",
      "Come say hello at the market.",
      "Good Things Are Spreading.",
    ];
    const positions = expected.map((text) => headings.findIndex((h) => h.includes(text)));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  test("never publishes unconfirmed business facts", async ({ page }) => {
    await page.goto("/");
    const text = await page.locator("body").innerText();

    // Draft-only values must not leak.
    expect(text).not.toMatch(/chia|flax/i);
    expect(text).not.toMatch(/\$\d/);
    expect(text).not.toContain("Pending:");
    // Neutral fallbacks appear instead.
    expect(text).toContain("Pricing coming soon");
    expect(text).toContain("complete ingredient list will be published");
    // Unreleased flavors are not presented.
    expect(text).not.toMatch(/cinnamon/i);
    // Brand rules.
    expect(text).not.toMatch(/[™®]/);
    expect(text).not.toMatch(/Bo[’']s Nut Butter/i);
  });

  test("shows the real photo of Bo and labels missing photography as placeholders", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("img", { name: /Bo, our dapple dachshund/ })).toBeVisible();
    await expect(page.getByRole("img", { name: /Placeholder image: Bo’s farmers market booth/ })).toBeVisible();
  });
});
