import { describe, expect, it } from "vitest";
import { parseEnv } from "@/config/env";
import sitemap from "./sitemap";

const entries = await sitemap();

describe("sitemap", () => {
  const urls = entries.map((entry) => new URL(entry.url).pathname);

  it("lists every public page", () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        "/",
        "/products",
        "/products/the-original",
        "/our-story",
        "/recipes",
        "/recipes/blueberry-muffin-smoothie",
        "/find-us",
        "/faq",
        "/contact",
      ]),
    );
  });

  it("leaves out unreleased products, draft legal pages and commerce pages", () => {
    expect(urls).not.toContain("/products/chocolate");
    expect(urls).not.toContain("/products/cinnamon");
    expect(urls).not.toContain("/privacy");
    expect(urls).not.toContain("/terms");
    expect(urls).not.toContain("/delivery");
    expect(urls).not.toContain("/refunds");
    expect(urls).not.toContain("/feedback");
    expect(urls).not.toContain("/cart");
  });

  it("includes the real product photo", () => {
    const product = entries.find((e) => e.url.endsWith("/products/the-original"));
    expect(product?.images?.[0]).toMatch(/\/images\/products\/the-original-4oz\.png$/);
  });
});

describe("indexing switch", () => {
  it("allows indexing in production by default", () => {
    expect(parseEnv({}).allowIndexing).toBe(true);
    expect(parseEnv({ VERCEL_ENV: "production" }).allowIndexing).toBe(true);
  });

  it("blocks preview deployments and staging", () => {
    expect(parseEnv({ VERCEL_ENV: "preview" }).allowIndexing).toBe(false);
    expect(parseEnv({ BLOCK_INDEXING: "true" }).allowIndexing).toBe(false);
  });
});
