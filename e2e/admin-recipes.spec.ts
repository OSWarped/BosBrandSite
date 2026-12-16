import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Recipes end to end: fill in a recipe (blank fields stay "coming soon"),
 * see the public page and Google's recipe data, add a photo, create, show,
 * hide and delete recipes. It changes recipes, so it runs with the editing
 * tests, after the others (scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1).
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

// Fields by id: Next.js keeps visited pages mounted (hidden), so labels can repeat.
const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
/** Accessibility problems, once the page's own title has arrived. */
const wcag = async (page: Page, title: RegExp) => {
  await expect(page).toHaveTitle(title);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};
const QUANTITIES = ["2 tbsp", "1 cup", "1 scoop", "1 cup", "4 cubes"];

test("fill in a recipe: blank stays coming soon, complete gives recipe data", async ({ page, request }) => {
  test.setTimeout(90_000);
  const slug = "blueberry-muffin-smoothie";
  const html = async () => (await request.get(`/recipes/${slug}`)).text();
  await signIn(page);
  await page.getByRole("main").getByRole("link", { name: "Recipes", exact: true }).click();
  await expect(page.getByRole("row", { name: /Blueberry Muffin Smoothie/ })).toContainText("some quantities, steps, prep time, servings");
  expect(await wcag(page, /^Recipes \|/)).toEqual([]);
  await page.getByRole("link", { name: "Blueberry Muffin Smoothie" }).click();
  await expect(page.getByRole("heading", { name: "Not complete yet" })).toBeVisible();
  expect(await wcag(page, /^Edit recipe \|/)).toEqual([]);

  // A mistake is explained and nothing is saved.
  await page.locator("#recipe-title").fill("");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Title is required.")).toBeVisible();
  await page.locator("#recipe-title").fill("Blueberry Muffin Smoothie");

  // Part filled in: saved and shown, but the page still says the recipe is coming soon.
  const quantities = page.locator('input[name$=".quantity"]');
  await expect(quantities).toHaveCount(5);
  await quantities.nth(0).fill(QUANTITIES[0]);
  await quantities.nth(1).fill(QUANTITIES[1]);
  await page.locator("#recipe-instructions").fill("Add everything to a blender.\nBlend until smooth and creamy.");
  await page.locator("#recipe-prepTimeMinutes").fill("5");
  await page.locator("#recipe-servings").fill("1 smoothie");
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(status(page, "Saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not complete yet" })).toBeVisible();
  await expect(page.getByText("Still needed: some quantities.")).toBeVisible();
  await expect.poll(async () => (await html()).includes("Blend until smooth and creamy."), { timeout: 10_000 }).toBe(true);
  expect(await html()).toContain("still being finalized");
  expect(await html()).not.toContain('"@type":"Recipe"');

  // Complete: the note goes, and search engines get the recipe.
  for (let i = 2; i < 5; i++) await quantities.nth(i).fill(QUANTITIES[i]);
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(page.getByRole("heading", { name: "Complete", exact: true })).toBeVisible();
  await expect.poll(async () => (await html()).includes('"@type":"Recipe"'), { timeout: 10_000 }).toBe(true);
  expect(await html()).not.toContain("still being finalized");
  expect(await html()).toContain('"prepTime":"PT5M"');

  // Moving an ingredient changes the order on the site.
  await page.getByRole("button", { name: "Move down ingredient 1" }).click();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(status(page, "Saved.")).toBeVisible();
  await expect
    .poll(async () => {
      const h = await html();
      return h.indexOf("Blueberries") < h.indexOf("Mixed Nut Butter</a>");
    }, { timeout: 10_000 })
    .toBe(true);

  await page.goto(`/recipes/${slug}`);
  await expect(page.getByRole("listitem").filter({ hasText: "Blueberries" })).toContainText("1 cup");
  await expect(page.getByText("Blend until smooth and creamy.")).toBeVisible();
  expect(await wcag(page, /^Blueberry Muffin Smoothie \|/)).toEqual([]);
});

test("add a photo, create, show, hide and delete recipes", async ({ page, request }) => {
  test.setTimeout(90_000);
  const sharp = (await import("sharp")).default;
  const stamp = Date.now();
  const title = `Test Bites ${stamp}`;
  const slug = `test-bites-${stamp}`;
  await signIn(page);

  // A photo goes live at once.
  await page.goto("/admin/recipes/nut-butter-yogurt-bowl");
  await page.locator("#recipe-photo-file").setInputFiles({
    name: "bowl.jpg",
    mimeType: "image/jpeg",
    buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#bd8654" } }).jpeg().toBuffer(),
  });
  await page.locator("#recipe-photo-alt").fill("A yogurt bowl with a swirl of The Original");
  await page.getByRole("button", { name: "Upload photo" }).click();
  await expect(status(page, "Photo saved.")).toBeVisible();
  await expect(page.locator("#recipe-photo-alt-current")).toHaveValue("A yogurt bowl with a swirl of The Original");
  await expect
    .poll(async () => (await (await request.get("/recipes/nut-butter-yogurt-bowl")).text()).includes('alt="A yogurt bowl with a swirl of The Original"'), {
      timeout: 10_000,
    })
    .toBe(true);

  // New: hidden, nothing confirmed, not on the site.
  await page.goto("/admin/recipes");
  await page.getByRole("link", { name: "New recipe" }).click();
  expect(await wcag(page, /^New recipe \|/)).toEqual([]);
  await page.locator("#new-recipe-title").fill(title);
  await page.locator("#new-recipe-slug").fill("blueberry-muffin-smoothie");
  await page.locator("#new-recipe-category").fill("Snacks");
  await page.locator("#new-recipe-description").fill("Banana coins with The Original.");
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect(page.getByText("This web address is, or was, used by another recipe.")).toBeVisible();
  await page.locator("#new-recipe-slug").fill("");
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect(status(page, "Created.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/admin/recipes/${slug}\\?created=1$`));
  expect((await request.get(`/recipes/${slug}`)).status()).toBe(404);

  // Shown: on the recipes page and in the sitemap, with "coming soon" for what's missing.
  await page.getByRole("radio", { name: "Shown" }).check();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(status(page, "Saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Delete" })).toHaveCount(0);
  await expect.poll(async () => (await (await request.get("/recipes")).text()).includes(title), { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => (await (await request.get("/sitemap.xml")).text()).includes(`/recipes/${slug}`), { timeout: 10_000 }).toBe(true);
  await page.goto(`/recipes/${slug}`);
  await expect(page.getByText("Ingredient list coming soon.")).toBeVisible();
  expect(await wcag(page, new RegExp(`^${title} \\|`))).toEqual([]);

  // Hidden again: gone from the site; once shown it can't be deleted.
  await page.goto(`/admin/recipes/${slug}`);
  await page.getByRole("radio", { name: "Hidden" }).check();
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expect(status(page, "Saved.")).toBeVisible();
  await expect.poll(async () => (await request.get(`/recipes/${slug}`)).status(), { timeout: 10_000 }).toBe(404);
  await expect(page.getByRole("heading", { name: "Delete" })).toHaveCount(0);

  // One never shown can be deleted.
  const spare = `Spare Recipe ${stamp}`;
  await page.goto("/admin/recipes/new");
  await page.locator("#new-recipe-title").fill(spare);
  await page.locator("#new-recipe-category").fill("Snacks");
  await page.locator("#new-recipe-description").fill("x");
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect(status(page, "Created.")).toBeVisible();
  await page.getByRole("button", { name: "Delete recipe" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByRole("checkbox", { name: new RegExp(`^Delete ${spare}`) }).check();
  await page.getByRole("button", { name: "Delete recipe" }).click();
  await expect(status(page, `Deleted ${spare}.`)).toBeVisible();
  await expect(page.getByRole("link", { name: spare })).toHaveCount(0);
});
