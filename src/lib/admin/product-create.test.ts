import { beforeEach, describe, expect, it } from "vitest";
import { products as productFiles } from "@/content/products";
import { type DB, migrate, openDatabase } from "../db/database";
import { importProducts, listRevisions, readProduct, readProducts } from "../db/product-store";
import {
  type NewProductInput,
  buildNewProduct,
  createProduct,
  deleteProduct,
  everPublished,
  newProductErrors,
  skuFor,
  slugFromName,
} from "./product-create";
import { publishDraft, publishProblems, saveDraft } from "./product-editor";

const by = { username: "bo", now: new Date("2026-12-16T12:00:00Z") };
const context = { ingredientIds: ["almonds", "cashews", "macadamias", "coconut"], recipeSlugs: [] };
const input = (changes: Partial<NewProductInput> = {}): NewProductInput => ({
  name: "Honey Cinnamon",
  slug: "",
  category: "Mixed Nut Butter",
  sku: "",
  sizeLabel: "4 oz (113 g)",
  netWeightGrams: "113",
  copyFrom: "",
  ...changes,
});

describe("new product names", () => {
  it("makes web addresses and SKUs from names", () => {
    expect(slugFromName("Honey & Cinnamon!")).toBe("honey-cinnamon");
    expect(slugFromName("Bo’s Crème Brûlée")).toBe("bos-creme-brulee");
    expect(slugFromName("   ")).toBe("");
    expect(skuFor("honey-cinnamon", 113)).toBe("BOS-HONEY-CINNAMON-4OZ");
    expect(skuFor("big-jar", 454)).toBe("BOS-BIG-JAR-16OZ");
  });
});

describe("creating and deleting products", () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, productFiles, { changedBy: "test", reason: "seed", now: by.now });
  });

  it("creates a hidden, coming-soon product with nothing confirmed, at the end of the list", () => {
    expect(newProductErrors(db, input())).toEqual({});
    expect(createProduct(db, input(), by)).toBe("honey-cinnamon");
    const p = readProduct(db, "honey-cinnamon")!;
    expect(p).toMatchObject({
      status: "draft",
      availability: "coming-soon",
      name: "Honey Cinnamon",
      review: { label: false, safety: false },
      ingredients: { status: "pending" },
      allergens: { status: "pending" },
      tcs: { status: "pending" },
      featuredIngredients: [],
    });
    expect(p.qrCode).toBeUndefined();
    expect(p.images[0]).toMatchObject({ kind: "placeholder", label: "Honey Cinnamon" });
    expect(p.variants).toEqual([
      { sku: "BOS-HONEY-CINNAMON-4OZ", sizeLabel: "4 oz (113 g)", netWeightGrams: 113, price: { status: "pending", note: "Not priced" }, inventory: { tracked: false } },
    ]);
    expect(readProducts(db).at(-1)?.slug).toBe("honey-cinnamon");
    expect(listRevisions(db, "honey-cinnamon")).toEqual([
      expect.objectContaining({ changedBy: "admin:bo", reason: "Created in the admin area." }),
    ]);
  });

  it("copies descriptions and keeps facts only as unconfirmed working copies", () => {
    const original = readProduct(db, "the-original")!;
    createProduct(db, input({ name: "The Original Big Jar", sizeLabel: "16 oz (454 g)", netWeightGrams: "454", copyFrom: "the-original" }), by);
    const p = readProduct(db, "the-original-big-jar")!;
    expect(p.description).toEqual(original.description);
    expect(p.shortDescription).toBe(original.shortDescription);
    expect(p.suggestedUses).toEqual(original.suggestedUses);
    expect(p.featuredIngredients).toEqual([]);
    expect(p.relatedRecipes).toEqual([]);
    for (const fact of [p.ingredients, p.allergens, p.nutrition, p.storage, p.tcs, p.variants[0].price]) {
      expect(fact.status).toBe("pending");
    }
    expect(p.ingredients).toMatchObject({ note: "Copied from The Original: confirm for this product" });
    expect(p.variants[0].sku).toBe("BOS-THE-ORIGINAL-BIG-JAR-16OZ");
    expect(listRevisions(db, p.slug)[0].reason).toBe("Created in the admin area, starting from The Original.");
  });

  it("refuses missing, malformed and duplicate details", () => {
    expect(newProductErrors(db, input({ name: "", slug: "" }))).toMatchObject({ name: "Name is required.", slug: expect.any(String) });
    expect(newProductErrors(db, input({ slug: "Not OK" }))).toHaveProperty("slug");
    expect(newProductErrors(db, input({ slug: "new" }))).toMatchObject({ slug: "“new” is reserved. Choose another web address." });
    expect(newProductErrors(db, input({ slug: "the-original" }))).toMatchObject({ slug: "Another product already uses this web address." });
    expect(newProductErrors(db, input({ sku: "BOS-ORIGINAL-4OZ" }))).toMatchObject({ sku: "Another product already uses this SKU." });
    expect(newProductErrors(db, input({ sku: "bad sku!" }))).toHaveProperty("sku");
    expect(newProductErrors(db, input({ netWeightGrams: "a lot" }))).toHaveProperty("netWeightGrams");
    expect(newProductErrors(db, input({ sizeLabel: " " }))).toHaveProperty("sizeLabel");
    expect(newProductErrors(db, input({ category: "" }))).toHaveProperty("category");
    expect(newProductErrors(db, input({ copyFrom: "nope" }))).toHaveProperty("copyFrom");
    expect(() => createProduct(db, input({ slug: "the-original" }), by)).toThrow(/already uses this web address/);
  });

  it("can't be shown until it's ready, then publishes like any product", () => {
    createProduct(db, input(), by);
    const live = readProduct(db, "honey-cinnamon")!;
    const shown = { ...live, status: "published" as const };
    expect(publishProblems(shown, live, readProducts(db), context)).toContain(
      "A product that is coming soon can’t be shown on the site. Hide it, or change its availability.",
    );
    const ready = { ...shown, availability: "farmers-markets" as const, shortDescription: "Sweet and warm.", description: ["Sweet and warm."] };
    saveDraft(db, ready, by);
    expect(publishDraft(db, "honey-cinnamon", { ...by, context })).toEqual({ ok: true });
    expect(everPublished(db, "honey-cinnamon")).toBe(true);
  });

  it("deletes a product that was never published, keeps its history and reserves its address", () => {
    createProduct(db, input(), by);
    saveDraft(db, { ...readProduct(db, "honey-cinnamon")!, shortDescription: "Work in progress." }, by);
    deleteProduct(db, "honey-cinnamon", by);
    expect(readProduct(db, "honey-cinnamon")).toBeNull();
    expect(db.prepare("SELECT COUNT(*) FROM product_drafts WHERE slug = 'honey-cinnamon'").pluck().get()).toBe(0);
    expect(db.prepare("SELECT COUNT(*) FROM product_skus WHERE slug = 'honey-cinnamon'").pluck().get()).toBe(0);
    expect(listRevisions(db, "honey-cinnamon").map((r) => r.reason)).toEqual([
      "Created in the admin area.",
      "Deleted in the admin area (it was never published).",
    ]);
    expect(newProductErrors(db, input())).toMatchObject({ slug: "This web address was used by a product that was deleted. Choose another." });
    // The SKU is free again: nothing was ever sold under it.
    expect(newProductErrors(db, input({ slug: "honey-cinnamon-2", sku: "BOS-HONEY-CINNAMON-4OZ" }))).toEqual({});
  });

  it("never deletes a product that has been on the site, even if it's hidden now", () => {
    expect(() => deleteProduct(db, "the-original", by)).toThrow(/has been on the site/);
    createProduct(db, input(), by);
    const p = readProduct(db, "honey-cinnamon")!;
    saveDraft(db, { ...p, status: "published", availability: "farmers-markets", description: ["Sweet."] }, by);
    publishDraft(db, "honey-cinnamon", { ...by, context });
    saveDraft(db, { ...readProduct(db, "honey-cinnamon")!, status: "draft" }, by);
    publishDraft(db, "honey-cinnamon", { ...by, context });
    expect(readProduct(db, "honey-cinnamon")?.status).toBe("draft");
    expect(() => deleteProduct(db, "honey-cinnamon", by)).toThrow(/has been on the site/);
    // Concepts imported as hidden drafts and never shown can go.
    expect(everPublished(db, "chocolate")).toBe(false);
    deleteProduct(db, "chocolate", by);
    expect(readProduct(db, "chocolate")).toBeNull();
  });

  it("builds a valid document from a blank start", () => {
    const p = buildNewProduct(input(), null);
    expect(p.description).toEqual([""]);
    expect(p.shortDescription).toBe("");
  });
});
