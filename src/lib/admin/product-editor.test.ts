// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { products as productFiles } from "@/content/products";
import { type Product, product as productSchema } from "@/content/schema";
import { type DB, migrate, openDatabase } from "../db/database";
import { AdminEditConflictError, importProducts, listRevisions, readProduct, readProducts } from "../db/product-store";
import {
  MAX_PHOTOS,
  allergenReminders,
  applySignOffRules,
  changePhotos,
  editPhotos,
  discardDraft,
  draftSlugs,
  getDraft,
  publishDraft,
  publishProblems,
  restoreAsDraft,
  saveDraft,
  saveEdit,
  setSignOff,
  signOffProblems,
} from "./product-editor";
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
    expect(listRevisions(db, "the-original").at(-1)).toMatchObject({ changedBy: "admin:bo", reason: "Shorter blurb." });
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

// --- Stage 2b: label and safety information ---------------------------------------

/** The Original with every label fact confirmed and both sign-offs given. */
const approved: Product = {
  ...original,
  ingredients: { status: "verified", value: ["Almonds", "Cashews", "Macadamia nuts", "Coconut"] },
  allergens: { status: "verified", value: { contains: ["Almonds", "Cashews", "Macadamia nuts", "Coconut"] } },
  storage: { status: "verified", value: "Store in a cool, dry place." },
  tcs: { status: "verified", value: "non-tcs" },
  recipeVersion: "2027-01",
  review: { label: true, safety: true },
};

describe("label and safety fields in the form", () => {
  it("round-trips confirmed facts, nutrition rows and the recipe version", () => {
    const withNutrition: Product = {
      ...approved,
      nutrition: {
        status: "verified",
        value: {
          servingSize: "2 Tbsp (32g)",
          servingsPerContainer: "about 3.5",
          rows: [
            { label: "Calories", amount: "190" },
            { label: "Total Fat", amount: "17g", dailyValue: "22%" },
          ],
        },
      },
    };
    const values = productToForm(withNutrition);
    expect(values.nutritionRows).toBe("Calories | 190\nTotal Fat | 17g | 22%");
    expect(productFromForm(withNutrition, values)).toEqual({ ok: true, product: withNutrition });
  });

  it("keeps what was typed for an unconfirmed fact as its working draft", () => {
    const values = { ...productToForm(original), storage: "Refrigerate after opening.", storageStatus: "pending", storageNote: "Check with DSHS" };
    const result = productFromForm(original, values);
    expect(result.ok && result.product.storage).toEqual({ status: "pending", note: "Check with DSHS", draft: "Refrigerate after opening." });
  });

  it("needs a value to confirm a fact, and a note while it isn't", () => {
    const values = {
      ...productToForm(original),
      ingredients: "",
      ingredientsStatus: "verified",
      tcs: "",
      tcsStatus: "verified",
      storageStatus: "pending",
      storageNote: "",
      nutritionRows: "Calories",
    };
    const result = productFromForm(original, values);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["ingredients", "nutritionRows", "storageNote", "tcs"]);
  });

  it("never takes sign-offs from the form", () => {
    const values = { ...productToForm(original), review: "true", reviewLabel: "on" } as Record<string, string | string[]>;
    const result = productFromForm(original, values);
    expect(result.ok && result.product.review).toEqual(original.review);
  });
});

describe("sign-off rules", () => {
  const change = (p: Partial<Product>) => applySignOffRules(approved, { ...approved, ...p });

  it("clears label approval when anything on the label changes", () => {
    for (const p of [
      { name: "The Original Plus" },
      { category: "Nut Butter" },
      { ingredients: { status: "verified" as const, value: ["Almonds", "Cashews"] } },
      { allergens: { status: "verified" as const, value: { contains: ["Almonds"], crossContact: "Made near peanuts." } } },
      { storage: { status: "pending" as const, note: "Rechecking" } },
      { recipeVersion: "2027-02" },
      { variants: [{ ...approved.variants[0], netWeightGrams: 120 }] },
    ]) {
      expect(change(p).cleared, JSON.stringify(p)).toContain("label");
      expect(change(p).product.review.label).toBe(false);
    }
  });

  it("clears the safety review only when its facts change", () => {
    expect(change({ tcs: { status: "verified", value: "tcs" } }).cleared).toEqual(["safety"]);
    expect(change({ name: "Renamed" }).cleared).toEqual(["label"]);
    expect(change({ storage: { status: "verified", value: "Refrigerate." } }).cleared).toEqual(["label", "safety"]);
  });

  it("leaves sign-offs alone for other changes, including a pending fact's working draft", () => {
    expect(change({ shortDescription: "New blurb", seo: { title: "New" } }).cleared).toEqual([]);
    const pendingStorage = { ...approved, storage: { status: "pending" as const, note: "a" }, review: { label: false, safety: false } };
    expect(applySignOffRules(pendingStorage, { ...pendingStorage, storage: { status: "pending", note: "b", draft: "x" } }).cleared).toEqual([]);
  });

  it("only allows a sign-off on confirmed facts", () => {
    expect(signOffProblems(original, "label")).toEqual([expect.stringMatching(/ingredients, allergens, storage instructions/)]);
    expect(signOffProblems(original, "safety")).toEqual([expect.stringMatching(/storage instructions, TCS classification/)]);
    expect(signOffProblems(approved, "label")).toEqual([]);
    expect(publishProblems({ ...original, review: { label: true, safety: false } }, original, files, context)).toEqual([
      expect.stringMatching(/Label approval needs/),
    ]);
  });
});

describe("allergen reminder", () => {
  it("prompts when an ingredient suggests an allergen the list doesn't mention", () => {
    expect(allergenReminders(approved)).toEqual([]);
    const withSesame: Product = {
      ...approved,
      ingredients: { status: "verified", value: ["Almonds", "Sesame seeds", "Coconut milk", "Whey"] },
    };
    const reminders = allergenReminders(withSesame);
    expect(reminders.join(" ")).toMatch(/Sesame seeds/);
    expect(reminders.join(" ")).toMatch(/Whey/);
    expect(reminders.join(" ")).not.toMatch(/Coconut milk/);
  });

  it("also checks working drafts", () => {
    const drafted: Product = {
      ...original,
      ingredients: { status: "pending", note: "x", draft: ["Peanuts"] },
      allergens: { status: "pending", note: "x" },
    };
    expect(allergenReminders(drafted)).toEqual([expect.stringMatching(/Peanuts/)]);
  });
});

describe("sign-offs on drafts", () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, [approved, ...files.filter((p) => p.slug !== "the-original")], { changedBy: "test", reason: "seed", now: by.now });
  });

  it("clears approvals when a saved edit changes their facts, and records it", () => {
    const result = saveEdit(db, { ...approved, ingredients: { status: "verified", value: ["Almonds"] } }, by);
    expect(result).toEqual({ saved: true, cleared: ["label", "safety"] });
    expect(getDraft(db, "the-original")?.product.review).toEqual({ label: false, safety: false });
    expect(getDraft(db, "the-original")?.signoffs).toMatchObject([
      { kind: "label", approved: false, why: "facts changed" },
      { kind: "safety", approved: false, why: "facts changed" },
    ]);
  });

  it("gives and withdraws sign-offs as their own step, and publishes them into the history", () => {
    saveEdit(db, { ...approved, recipeVersion: "2027-02" }, by);
    expect(getDraft(db, "the-original")?.product.review.label).toBe(false);
    expect(setSignOff(db, "the-original", "label", true, by)).toEqual({ ok: true });
    expect(setSignOff(db, "the-original", "safety", true, by)).toEqual({ ok: true });
    expect(getDraft(db, "the-original")?.product.review).toEqual({ label: true, safety: true });
    expect(publishDraft(db, "the-original", { ...by, reason: "New recipe version", context })).toEqual({ ok: true });
    const reason = listRevisions(db, "the-original").at(-1)!.reason;
    expect(reason).toMatch(/^New recipe version\. /);
    expect(reason).toMatch(/Label approval cleared \(facts changed\) by bo/);
    expect(reason).toMatch(/Label approval given by bo/);
    expect(reason).toMatch(/Safety review given by bo/);
  });

  it("refuses a sign-off on unconfirmed facts", () => {
    saveEdit(db, { ...approved, storage: { status: "pending", note: "Rechecking" } }, by);
    expect(setSignOff(db, "the-original", "label", true, by)).toMatchObject({ ok: false, problems: [expect.stringMatching(/storage/)] });
    expect(getDraft(db, "the-original")?.product.review.label).toBe(false);
  });

  it("withdrawing an approval on the live product makes a draft; re-approving undoes it", () => {
    expect(setSignOff(db, "the-original", "label", false, by)).toEqual({ ok: true });
    expect(getDraft(db, "the-original")?.product.review.label).toBe(false);
    setSignOff(db, "the-original", "label", true, by);
    expect(getDraft(db, "the-original")).toBeNull();
  });
});

describe("photos", () => {
  const jar = (n: number) => ({ kind: "image" as const, src: `/media/${String(n).padStart(32, "0")}.jpg`, alt: `Photo ${n}`, width: 40, height: 30 });
  const chocolate = files.find((p) => p.slug === "chocolate")!;

  it("replaces the placeholder with the first photo, then adds after it", () => {
    expect(chocolate.images[0].kind).toBe("placeholder");
    const one = changePhotos(chocolate, { op: "add", image: jar(1) });
    expect(one.images).toEqual([jar(1)]);
    expect(changePhotos(one, { op: "add", image: jar(2) }).images).toEqual([jar(1), jar(2)]);
  });

  it("replaces, reorders and re-describes photos", () => {
    const two = { ...original, images: [jar(1), jar(2)] };
    expect(changePhotos(two, { op: "add", image: jar(3), replace: 0 }).images).toEqual([jar(3), jar(2)]);
    expect(changePhotos(two, { op: "move", index: 1, by: -1 }).images).toEqual([jar(2), jar(1)]);
    expect(changePhotos(two, { op: "move", index: 0, by: -1 }).images).toEqual(two.images);
    expect(changePhotos(two, { op: "alt", index: 1, alt: "  New words  " }).images[1]).toMatchObject({ alt: "New words" });
  });

  it("brings the placeholder back when the last photo is removed", () => {
    const one = { ...original, images: [jar(1)] };
    expect(changePhotos(one, { op: "remove", index: 0 }).images).toEqual([
      { kind: "placeholder", label: "The Original", needed: "Product photography", aspect: "portrait" },
    ]);
  });

  it("requires a description, a real photo index and a sensible number of photos", () => {
    expect(() => changePhotos(original, { op: "add", image: { ...jar(1), alt: " " } })).toThrow(/Describe the photo/);
    expect(() => changePhotos(original, { op: "remove", index: 5 })).toThrow(/isn’t there/);
    const full = { ...original, images: Array.from({ length: MAX_PHOTOS }, (_, i) => jar(i)) };
    expect(() => changePhotos(full, { op: "add", image: jar(99) })).toThrow(/up to 12/);
  });

  it("goes into the draft and never clears sign-offs", () => {
    const db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, [approved, ...files.filter((p) => p.slug !== "the-original")], { changedBy: "test", reason: "seed" });
    editPhotos(db, "the-original", { op: "add", image: jar(1) }, by);
    const draft = getDraft(db, "the-original")!;
    expect(draft.product.images).toEqual([...approved.images, jar(1)]);
    expect(draft.product.review).toEqual({ label: true, safety: true });
    expect(readProduct(db, "the-original")?.images).toEqual(approved.images);
  });
});
