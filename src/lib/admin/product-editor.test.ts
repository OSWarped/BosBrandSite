// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { products as productFiles } from "@/content/products";
import { type Product, product as productSchema } from "@/content/schema";
import { type DB, migrate, openDatabase } from "../db/database";
import { AdminEditConflictError, importProducts, listRevisions, readProduct, readProducts } from "../db/product-store";
import { discardDraft, draftSlugs, getDraft, publishDraft, publishProblems, restoreAsDraft, saveDraft } from "./product-editor";
import { formValues, productFromForm, productToForm } from "./product-form";

const files = z.array(productSchema).parse(productFiles);
const original = files.find((p) => p.slug === "the-original")!;
const context = { ingredientIds: ["almonds", "cashews", "macadamias", "coconut"], recipeSlugs: original.relatedRecipes };
const by = { username: "bo", now: new Date("2026-12-15T12:00:00Z") };
const edited = (changes: Partial<Product>): Product => ({ ...original, ...changes });

describe("product form", () => {
  it("round-trips a product unchanged", () => {
    for (const p of files) {
      const result = productFromForm(p, productToForm(p));
      expect(result).toEqual({ ok: true, product: p });
    }
  });

  it("reads paragraphs, lines, prices and checkboxes", () => {
    const values = productToForm(original);
    values.description = "First paragraph\ncontinues here.\n\n\nSecond paragraph.";
    values.suggestedUses = "On toast\n\n  In smoothies  ";
    values["variant.0.priceStatus"] = "verified";
    values["variant.0.price"] = "$12.5";
    values.featuredIngredients = ["almonds"];
    const result = productFromForm(original, values);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.product.description).toEqual(["First paragraph continues here.", "Second paragraph."]);
    expect(result.product.suggestedUses).toEqual(["On toast", "In smoothies"]);
    expect(result.product.variants[0].price).toEqual({ status: "verified", value: { amountCents: 1250, currency: "USD" } });
    expect(result.product.featuredIngredients).toEqual(["almonds"]);
    // Fields the form doesn't show are carried over.
    expect(result.product.ingredients).toEqual(original.ingredients);
    expect(result.product.review).toEqual(original.review);
    expect(result.product.images).toEqual(original.images);
  });

  it("keeps a pending price's working amount and requires a note", () => {
    const values = productToForm(original);
    values["variant.0.priceStatus"] = "pending";
    values["variant.0.price"] = "11";
    values["variant.0.priceNote"] = "";
    expect(productFromForm(original, values)).toMatchObject({ ok: false, errors: { "variant.0.priceNote": expect.any(String) } });
    values["variant.0.priceNote"] = "Awaiting final pricing";
    const result = productFromForm(original, values);
    expect(result.ok && result.product.variants[0].price).toEqual({
      status: "pending",
      note: "Awaiting final pricing",
      draft: { amountCents: 1100, currency: "USD" },
    });
  });

  it("adds a new size only when its row is filled in", () => {
    const values = productToForm(original);
    const unchanged = productFromForm(original, values);
    expect(unchanged.ok && unchanged.product.variants).toHaveLength(1);
    Object.assign(values, {
      "variant.1.sku": "BOS-ORIG-8OZ",
      "variant.1.sizeLabel": "8 oz (227 g)",
      "variant.1.netWeightGrams": "227",
      "variant.1.priceStatus": "pending",
      "variant.1.priceNote": "Awaiting pricing",
    });
    const result = productFromForm(original, values);
    expect(result.ok && result.product.variants[1]).toMatchObject({ sku: "BOS-ORIG-8OZ", inventory: { tracked: false } });
  });

  it("explains bad input per field", () => {
    const values = { ...productToForm(original), name: "", "variant.0.price": "twelve", "variant.0.priceStatus": "verified", availability: "nope" };
    const result = productFromForm(original, values);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["availability", "name", "variant.0.price"]);
  });

  it("turns FormData into values with checkbox lists", () => {
    const data = new FormData();
    data.append("name", "X");
    data.append("featuredIngredients", "almonds");
    data.append("featuredIngredients", "coconut");
    data.append("$ACTION_ID_abc", "");
    expect(formValues(data)).toEqual({ name: "X", featuredIngredients: ["almonds", "coconut"], relatedRecipes: [] });
  });
});

describe("publish rules", () => {
  it("accepts the product as it is", () => {
    expect(publishProblems(original, original, files, context)).toEqual([]);
  });

  it("never shows a coming-soon product", () => {
    expect(publishProblems(edited({ availability: "coming-soon" }), original, files, context)).toEqual([
      expect.stringMatching(/coming soon can’t be shown/),
    ]);
    expect(publishProblems(edited({ availability: "coming-soon", status: "draft" }), original, files, context)).toEqual([]);
  });

  it("only sells online with complete label information and a confirmed price", () => {
    const problems = publishProblems(edited({ availability: "online" }), original, files, context);
    expect(problems.join(" ")).toMatch(/still needs: .*label approval/);
    expect(problems.join(" ")).toMatch(/confirmed price/);
  });

  it("keeps the slug, QR code and existing sizes, and SKUs unique", () => {
    const other = files.find((p) => p.slug !== original.slug)!;
    const problems = publishProblems(
      edited({
        qrCode: "changed",
        variants: [{ ...original.variants[0], sku: other.variants[0].sku }],
      }),
      original,
      files,
      context,
    );
    expect(problems.join(" ")).toMatch(/QR code/);
    expect(problems.join(" ")).toMatch(new RegExp(`${original.variants[0].sku} can’t be removed`));
    expect(problems.join(" ")).toMatch(new RegExp(`already belongs to ${other.name}`));
  });

  it("only refers to ingredients and recipes that exist", () => {
    const problems = publishProblems(edited({ featuredIngredients: ["pecans"], relatedRecipes: ["nope"] }), original, files, context);
    expect(problems).toHaveLength(2);
  });
});

describe("drafts and publishing", () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, productFiles, { changedBy: "test", reason: "seed", now: by.now });
  });

  it("keeps the live product unchanged until a draft is published", () => {
    const change = edited({ shortDescription: "A new short description." });
    expect(saveDraft(db, change, by)).toEqual({ saved: true });
    expect(draftSlugs(db)).toEqual(new Set(["the-original"]));
    expect(readProduct(db, "the-original")).toEqual(original);
    expect(getDraft(db, "the-original")?.product).toEqual(change);
    expect(getDraft(db, "the-original")?.updatedBy).toBe("bo");

    expect(publishDraft(db, "the-original", { ...by, reason: "Shorter blurb", context })).toEqual({ ok: true });
    expect(readProduct(db, "the-original")?.shortDescription).toBe("A new short description.");
    expect(getDraft(db, "the-original")).toBeNull();
    expect(listRevisions(db, "the-original").at(-1)).toMatchObject({ changedBy: "admin:bo", reason: "Shorter blurb" });
    // Other products untouched, order kept.
    expect(readProducts(db).map((p) => p.slug)).toEqual(files.map((p) => p.slug));
  });

  it("drops a draft that matches the live product, and can discard one", () => {
    saveDraft(db, edited({ name: "Changed" }), by);
    expect(saveDraft(db, original, by)).toEqual({ saved: false });
    expect(getDraft(db, "the-original")).toBeNull();
    saveDraft(db, edited({ name: "Changed" }), by);
    discardDraft(db, "the-original");
    expect(getDraft(db, "the-original")).toBeNull();
  });

  it("refuses to publish a draft that breaks the rules, keeping the draft", () => {
    saveDraft(db, edited({ availability: "coming-soon" }), by);
    const result = publishDraft(db, "the-original", { ...by, context });
    expect(result).toMatchObject({ ok: false, problems: [expect.stringMatching(/coming soon/)] });
    expect(getDraft(db, "the-original")).not.toBeNull();
    expect(readProduct(db, "the-original")).toEqual(original);
  });

  it("refuses to publish over a live change made after the draft started", () => {
    saveDraft(db, edited({ name: "Draft name" }), by);
    importProducts(db, [edited({ name: "Imported name" }), ...files.slice(1)], { replace: true, changedBy: "cli", reason: "x" });
    const result = publishDraft(db, "the-original", { ...by, context });
    expect(result).toMatchObject({ ok: false, problems: [expect.stringMatching(/changed since this draft/)] });
    expect(readProduct(db, "the-original")?.name).toBe("Imported name");
  });

  it("restores an earlier version as a draft", () => {
    const first = listRevisions(db, "the-original")[0].id;
    saveDraft(db, edited({ name: "Renamed" }), by);
    publishDraft(db, "the-original", { ...by, context });
    expect(() => restoreAsDraft(db, "the-original", 999, by)).toThrow(/doesn’t exist/);
    restoreAsDraft(db, "the-original", first, by);
    expect(getDraft(db, "the-original")?.product).toEqual(original);
    expect(publishDraft(db, "the-original", { ...by, context })).toEqual({ ok: true });
    expect(readProduct(db, "the-original")).toEqual(original);
    expect(() => restoreAsDraft(db, "the-original", first, by)).toThrow(/same as the live product/);
  });

  it("makes the database the master copy: imports won't replace admin edits without --force", () => {
    saveDraft(db, edited({ name: "Edited in admin" }), by);
    publishDraft(db, "the-original", { ...by, context });
    expect(() => importProducts(db, productFiles, { replace: true, changedBy: "cli", reason: "x" })).toThrow(AdminEditConflictError);
    expect(readProduct(db, "the-original")?.name).toBe("Edited in admin");
    importProducts(db, productFiles, { replace: true, force: true, changedBy: "cli", reason: "x" });
    expect(readProduct(db, "the-original")).toEqual(original);
  });
});
