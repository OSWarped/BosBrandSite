import { expect, test } from "@playwright/test";

const PAGES = [
  "/",
  "/products",
  "/products/the-original",
  "/our-story",
  "/recipes",
  "/recipes/blueberry-muffin-smoothie",
  "/recipes/chocolate-nut-butter-smoothie",
  "/recipes/nut-butter-yogurt-bowl",
  "/find-us",
  "/faq",
  "/contact",
  "/feedback",
  "/privacy",
  "/terms",
];

test.describe("site-wide quality", () => {
  // These checks are about content and markup, not viewport, except where noted.
  test.skip(({ isMobile }) => isMobile, "desktop only");
  // Several tests below visit every page in turn.
  test.slow();

  test("every internal link resolves and every page has a unique title", async ({ page, request }) => {
    const links = new Set<string>();
    const titles = new Map<string, string>();

    for (const path of PAGES) {
      await page.goto(path);
      const title = await page.title();
      expect(titles.get(title), `"${title}" is used by ${titles.get(title)} and ${path}`).toBeUndefined();
      titles.set(title, path);

      for (const href of await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")!))) {
        if (href.startsWith("/") && !href.startsWith("//")) links.add(href.split("#")[0] || "/");
      }
    }

    for (const href of links) {
      const res = await request.get(href);
      expect(res.status(), `link to ${href}`).toBeLessThan(400);
    }
  });

  test("responses carry security headers", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  test("no development text or placeholders leak into production pages", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const text = await page.locator("body").innerText();
      for (const leak of ["Pending:", "TODO", "Lorem", "lorem ipsum", "undefined", "NaN", "[object Object]", "™", "®"]) {
        expect(text, `${path} contains "${leak}"`).not.toContain(leak);
      }
      // Bracketed placeholders are only allowed inside draft legal pages, which carry a visible draft notice.
      if (!["/privacy", "/terms"].includes(path)) expect(text, path).not.toMatch(/\[[A-Z][^\]]{3,}\]/);
    }
  });

  test("animations are switched off for visitors who prefer reduced motion", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");
    await page.mouse.wheel(0, 2000);
    const longest = await page.evaluate(() =>
      Math.max(
        0,
        ...document.getAnimations().map((a) => {
          const t = a.effect?.getComputedTiming();
          return Number(t?.duration ?? 0) + Number(t?.delay ?? 0);
        }),
      ),
    );
    expect(longest).toBeLessThan(50);
    await context.close();
  });
});

test.describe("small screens", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  test.skip(({ isMobile }) => isMobile, "runs once, at 320px");
  test.slow();

  test("no page scrolls sideways at 320px (WCAG reflow)", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
