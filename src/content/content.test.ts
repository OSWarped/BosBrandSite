// @vitest-environment node
import { describe, expect, it } from "vitest";
import { auditContent } from "@/lib/content-audit";
import { content, getProducts, getPublishedFaqs, getRecipes, isRecipeComplete, todayInTexas } from "@/lib/content";
import { published } from "./helpers";

const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);
const ids = (items: { id: string }[]) => items.map((i) => i.id);
const unique = (values: string[]) => new Set(values).size === values.length;

describe("content validity", () => {
  it("has unique slugs and ids", () => {
    expect(unique(slugs(content.products))).toBe(true);
    expect(unique(slugs(content.recipes))).toBe(true);
    expect(unique(ids(content.markets))).toBe(true);
    expect(unique(ids(content.marketEvents))).toBe(true);
    expect(unique(ids(content.faqs))).toBe(true);
  });

  it("only references things that exist", () => {
    const productSlugs = slugs(content.products);
    const recipeSlugs = slugs(content.recipes);
    const ingredientIds = ids(content.ingredients);
    const marketIds = ids(content.markets);

    for (const p of content.products) {
      expect(ingredientIds).toEqual(expect.arrayContaining(p.featuredIngredients));
      expect(recipeSlugs).toEqual(expect.arrayContaining(p.relatedRecipes));
    }
    for (const r of content.recipes) {
      expect(productSlugs).toEqual(expect.arrayContaining(r.relatedProducts));
      const lines = published(r.ingredients) ?? [];
      for (const line of lines) if (line.productSlug) expect(productSlugs).toContain(line.productSlug);
    }
    for (const e of content.marketEvents) {
      expect(marketIds).toContain(e.marketId);
      expect(productSlugs).toEqual(expect.arrayContaining(e.products));
      expect(e.endTime > e.startTime).toBe(true);
    }
  });
});

describe("content integrity rules", () => {
  it("features The Original with the four signature ingredients", () => {
    const original = content.products.find((p) => p.slug === "the-original");
    expect(original?.status).toBe("published");
    expect(original?.featuredIngredients).toEqual(["almonds", "cashews", "macadamias", "coconut"]);
    expect(original?.variants[0].sizeLabel).toBe("4 oz (113 g)");
  });

  it("never shows unreleased products publicly", async () => {
    const published = await getProducts();
    for (const p of published) expect(p.availability).not.toBe("coming-soon");
    expect(slugs(published)).not.toContain("chocolate");
    expect(slugs(published)).not.toContain("cinnamon");
  });

  it("does not sell online unless a product is marked online", () => {
    // Phase 1: nothing is marked purchasable online.
    for (const p of content.products) expect(p.availability).not.toBe("online");
  });

  it("only publishes FAQs with verified answers", () => {
    const published = getPublishedFaqs();
    expect(published.every((f) => f.answer.status === "verified")).toBe(true);
    const ids = published.map((f) => f.id);
    for (const sensitive of ["storage", "oil-separation", "allergens"]) expect(ids).not.toContain(sensitive);
  });

  it("never exposes a pending value through published()", () => {
    const original = content.products.find((p) => p.slug === "the-original")!;
    expect(original.ingredients.status).toBe("pending");
    expect(published(original.ingredients)).toBeUndefined();
    expect(published(original.variants[0].price)).toBeUndefined();
  });

  it("does not present unapproved recipes as complete", async () => {
    for (const r of await getRecipes()) expect(isRecipeComplete(r)).toBe(false);
  });

  it("does not invent contact details, social handles or market dates", () => {
    expect(content.site.contact.email.status).toBe("pending");
    expect(content.site.social.status).toBe("pending");
    expect(content.markets).toEqual([]);
    expect(content.marketEvents).toEqual([]);
    expect(content.retailPartners).toEqual([]);
  });
});

describe("content audit", () => {
  it("lists pending facts and placeholder assets for the launch checklist", () => {
    const items = auditContent(content);
    expect(items.some((i) => i.kind === "pending" && i.path.includes("products[the-original].ingredients"))).toBe(true);
    expect(items.some((i) => i.kind === "placeholder" && i.path.includes("ingredients[almonds]"))).toBe(true);
    expect(items.every((i) => i.note.length > 0)).toBe(true);
  });
});

describe("todayInTexas", () => {
  it("uses Central time, not UTC", () => {
    // 2027-01-10 03:00 UTC is still the evening of Jan 9 in Texas.
    expect(todayInTexas(new Date("2027-01-10T03:00:00Z"))).toBe("2027-01-09");
  });
});
