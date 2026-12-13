import { type Page, expect, test } from "@playwright/test";

// SEO output only differs by URL, not viewport.
test.skip(({ isMobile }) => isMobile, "desktop only");

/** Path + query of an absolute URL, so it can be fetched from the test server. */
const local = (url: string) => {
  const u = new URL(url);
  return u.pathname + u.search;
};

async function jsonLd(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((text) => {
    const doc = JSON.parse(text);
    return doc["@graph"] ?? [doc];
  }) as { "@type": string; [key: string]: unknown }[];
}

test("robots.txt allows crawling and points to the sitemap", async ({ request }) => {
  const body = await (await request.get("/robots.txt")).text();
  expect(body).toContain("Allow: /");
  expect(body).toContain("Disallow: /cart");
  expect(body).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);
});

test("sitemap lists public pages only", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/products/the-original", "/recipes/blueberry-muffin-smoothie", "/find-us", "/our-story"]) {
    expect(xml).toContain(`${path}</loc>`);
  }
  for (const path of ["/products/chocolate", "/products/cinnamon", "/privacy", "/cart"]) {
    expect(xml).not.toContain(`${path}</loc>`);
  }
});

const pages = [
  { path: "/", image: "image/png" },
  { path: "/products/the-original", image: "image/png" },
  { path: "/our-story", image: "image/jpeg" },
  { path: "/recipes/blueberry-muffin-smoothie", image: "image/png" },
  { path: "/faq", image: "image/png" },
];

for (const { path, image } of pages) {
  test(`${path} has a description, canonical URL and a working social image`, async ({ page, request }) => {
    await page.goto(path);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.{50,}/);

    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(local(canonical!).replace(/\/$/, "") || "/").toBe(path === "/" ? "/" : path);

    const og = await page.locator('meta[property="og:image"]').getAttribute("content");
    const res = await request.get(local(og!));
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe(image);
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", /.+/);
  });
}

test("homepage describes the organization without unconfirmed facts", async ({ page }) => {
  await page.goto("/");
  const org = (await jsonLd(page)).find((n) => n["@type"] === "Organization");
  expect(org).toMatchObject({ name: "Bo’s", slogan: "Short on Ingredients. Long on Flavor.", foundingDate: "2026" });
  expect(org).not.toHaveProperty("legalName");
  expect(org).not.toHaveProperty("email");
  expect(org).not.toHaveProperty("sameAs");
});

test("product page has Product data with no price while it is unconfirmed", async ({ page }) => {
  await page.goto("/products/the-original");
  const nodes = await jsonLd(page);
  const product = nodes.find((n) => n["@type"] === "Product");
  expect(product).toMatchObject({ name: "The Original Mixed Nut Butter", sku: "BOS-ORIGINAL-4OZ" });
  expect(product).not.toHaveProperty("offers");
  expect(nodes.some((n) => n["@type"] === "BreadcrumbList")).toBe(true);
});

test("recipes with unapproved quantities publish no Recipe data", async ({ page }) => {
  await page.goto("/recipes/blueberry-muffin-smoothie");
  const types = (await jsonLd(page)).map((n) => n["@type"]);
  expect(types).toContain("BreadcrumbList");
  expect(types).not.toContain("Recipe");
});
