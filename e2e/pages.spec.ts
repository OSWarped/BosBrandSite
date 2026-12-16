import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

const PAGES = [
  "/products",
  "/products/the-original",
  "/our-story",
  "/recipes",
  "/recipes/blueberry-muffin-smoothie",
  "/find-us",
  "/faq",
  "/contact",
  "/feedback",
  "/privacy",
  "/terms",
];

for (const path of PAGES) {
  test(`${path} loads, has one h1, and passes WCAG A/AA checks`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);

    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/[™®]/);
    expect(text).not.toContain("Pending:");
  });
}

test.describe("404s", () => {
  for (const path of ["/products/chocolate", "/products/cinnamon", "/recipes/not-a-recipe", "/nope", "/cart", "/delivery", "/refunds", "/order/confirmed?session_id=cs_test_abcdefghijkl", "/p/not-a-code"]) {
    test(`${path} is not found`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page wandered off.");
    });
  }
});

test.describe("product page", () => {
  test("shows honest fallbacks for unconfirmed facts", async ({ page }) => {
    await page.goto("/products/the-original");
    const main = page.locator("main");
    await expect(main).toContainText("Pricing coming soon");
    await expect(main).toContainText("Nutrition information coming soon");
    await expect(main).toContainText("always check the jar label");
    await expect(main).not.toContainText(/chia|flax/i);
    await expect(page.getByRole("link", { name: "Find Us Locally" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /add to bag/i })).toHaveCount(0);
  });

  test("has a label information section with the exact cottage food disclosure", async ({ page }) => {
    await page.goto("/products/the-original");
    const label = page.getByRole("region", { name: "Label information" });
    await expect(label).toContainText("The Original Mixed Nut Butter");
    await expect(label).toContainText("4 oz (113 g)");
    await expect(label).toContainText("Storage instructions coming soon");
    await expect(label).toContainText(
      "THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.",
    );
    await expect(page.getByRole("link", { name: "Share private feedback" })).toHaveAttribute("href", "/feedback?product=the-original");
  });

  test("the jar's QR link goes permanently to the product page", async ({ page, request }) => {
    const response = await request.get("/p/original", { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(/\/products\/the-original$/);
    await page.goto("/p/original");
    await expect(page).toHaveURL(/\/products\/the-original$/);
  });
});

test.describe("recipes", () => {
  test("search and category filters narrow the list", async ({ page }) => {
    await page.goto("/recipes");
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(3);

    // Typing straight away, possibly before the page is interactive, must still filter.
    await page.getByLabel("Search recipes").fill("blueberries");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Blueberry Muffin Smoothie");

    await page.getByLabel("Search recipes").fill("");
    await page.getByRole("button", { name: "Bowls" }).click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Bowls" })).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Search recipes").fill("zzz");
    await expect(page.getByText("No recipes match that search.")).toBeVisible();
  });

  test("recipe pages do not present unapproved recipes as final", async ({ page }) => {
    await page.goto("/recipes/blueberry-muffin-smoothie");
    const main = page.locator("main");
    await expect(main).toContainText("still being finalized");
    for (const ingredient of ["Blueberries", "Protein powder", "Almond milk", "Ice"]) {
      await expect(main).toContainText(ingredient);
    }
    await expect(main).toContainText("Step-by-step instructions coming soon");
    await expect(page.getByRole("link", { name: "Bo’s The Original Mixed Nut Butter" })).toHaveAttribute(
      "href",
      "/products/the-original",
    );
  });
});

test.describe("content integrity on inner pages", () => {
  test("FAQ only shows verified answers", async ({ page }) => {
    await page.goto("/faq");
    await expect(page.locator("details")).toHaveCount(4);
    await page.getByText("Do you ship?").click();
    await expect(page.getByText(/operates under the Texas Cottage Food Law/)).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/stored|oil separation|allergens are present/i);
    await page.getByText("What is mixed nut butter?").click();
    await expect(page.getByText(/blending more than one kind of nut/)).toBeVisible();
  });

  test("Our Story tells the family’s story, in order", async ({ page }) => {
    await page.goto("/our-story");
    const headings = await page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
    expect(headings).toEqual(["It started with a smoothie", "Tasting and testing", "Giving it a go", "Meet Bo", "What’s next"]);
    await expect(page.getByRole("main")).toContainText("named after former Ole Miss quarterback Bo Wallace");
  });

  test("Find Us shows an honest empty state, not invented dates", async ({ page }) => {
    await page.goto("/find-us");
    await expect(page.getByRole("heading", { name: "Market dates coming soon" })).toBeVisible();
  });

  test("legal drafts are flagged and kept out of search engines", async ({ page }) => {
    for (const path of ["/privacy", "/terms"]) {
      await page.goto(path);
      await expect(page.getByText("Draft: pending legal review")).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    }
  });

  test("contact form lists all six categories", async ({ page }) => {
    await page.goto("/contact");
    const options = await page.getByLabel("What’s this about?").locator("option").allTextContents();
    expect(options).toEqual([
      "Choose a topic",
      "General inquiries",
      "Product questions",
      "Farmers markets",
      "Wholesale opportunities",
      "Retail partnerships",
      "Customer support",
    ]);
  });
});
