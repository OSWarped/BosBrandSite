import { beforeEach, describe, expect, it } from "vitest";
import { products as productFiles } from "@/content/products";
import { recipes as recipeFiles } from "@/content/recipes";
import { isRecipeComplete } from "@/lib/content";
import { recipeLd } from "@/lib/structured-data";
import { type DB, migrate, openDatabase } from "../db/database";
import { importProducts, readProduct } from "../db/product-store";
import { importRecipes, readRecipe, readRecipes, recipeHistory } from "../db/recipe-store";
import { saveDraft } from "./product-editor";
import {
  type RecipeValues,
  createRecipe,
  deleteProblem,
  deleteRecipe,
  missingForComplete,
  productsLinkingTo,
  recipeToValues,
  setRecipePhoto,
  updateRecipe,
} from "./recipe-editor";

const who = { username: "bo", now: new Date("2026-12-16T12:00:00Z") };
const productSlugs = productFiles.map((p) => p.slug);
const ctx = { baseUrl: new URL("https://bosbrand.example") };

let db: DB;
beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
  importProducts(db, productFiles, { changedBy: "test", reason: "seed" });
  importRecipes(db, recipeFiles, { changedBy: "test", reason: "seed", at: "2026-12-01T00:00:00Z" });
});

const values = (slug: string, changes: Partial<RecipeValues> = {}): RecipeValues => ({ ...recipeToValues(readRecipe(db, slug)!), ...changes });
const ok = <T,>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

describe("editing a recipe", () => {
  it("filling in every field completes the recipe; Google's recipe data appears", () => {
    const slug = "blueberry-muffin-smoothie";
    expect(missingForComplete(readRecipe(db, slug)!)).toEqual(["some quantities", "steps", "prep time", "servings"]);
    const rows = values(slug).ingredients.map((r, i) => ({ ...r, quantity: ["2 tbsp", "1 cup", "1 scoop", "1 cup", "4 cubes"][i] }));
    ok(
      updateRecipe(
        db,
        slug,
        values(slug, { ingredients: rows, instructions: "Add everything to a blender.\n\n  Blend until smooth.  ", prepTimeMinutes: "5", servings: "1 smoothie" }),
        productSlugs,
        who,
      ),
    );
    const recipe = readRecipe(db, slug)!;
    expect(isRecipeComplete(recipe)).toBe(true);
    expect(missingForComplete(recipe)).toEqual([]);
    expect(recipe.instructions).toEqual({ status: "verified", value: ["Add everything to a blender.", "Blend until smooth."] });
    expect(recipe.ingredients.status === "verified" && recipe.ingredients.value[0]).toEqual({
      name: "Bo’s The Original Mixed Nut Butter",
      quantity: { status: "verified", value: "2 tbsp" },
      productSlug: "the-original",
    });
    expect(recipeLd(recipe, ctx)).toMatchObject({ recipeYield: "1 smoothie", prepTime: "PT5M", recipeIngredient: expect.arrayContaining(["1 cup Blueberries"]) });
    expect(recipeHistory(db, slug)[0]).toMatchObject({ changedBy: "admin:bo", reason: "Edited in the admin area." });
  });

  it("a blank field stays not confirmed, keeping its note; nothing is guessed", () => {
    const slug = "blueberry-muffin-smoothie";
    const rows = values(slug).ingredients.map((r, i) => (i === 1 ? { ...r, quantity: "1 cup" } : r));
    ok(updateRecipe(db, slug, values(slug, { ingredients: rows, prepTimeMinutes: "5" }), productSlugs, who));
    const recipe = readRecipe(db, slug)!;
    expect(recipe.ingredients.status === "verified" && recipe.ingredients.value.map((i) => i.quantity.status)).toEqual([
      "pending",
      "verified",
      "pending",
      "pending",
      "pending",
    ]);
    expect(recipe.ingredients.status === "verified" && recipe.ingredients.value[0].quantity).toEqual({
      status: "pending",
      note: "Quantity to be confirmed",
    });
    expect(recipe.instructions).toEqual({ status: "pending", note: "Preparation steps to be supplied and approved" });
    expect(recipe.servings.status).toBe("pending");
    expect(isRecipeComplete(recipe)).toBe(false);
    expect(recipeLd(recipe, ctx)).toBeNull();
    // Clearing a confirmed value makes it not confirmed again.
    ok(updateRecipe(db, slug, values(slug, { prepTimeMinutes: "" }), productSlugs, who));
    expect(readRecipe(db, slug)!.prepTimeMinutes).toEqual({ status: "pending", note: "To be confirmed" });
  });

  it("keeps ingredient order as entered and drops empty rows", () => {
    const slug = "chocolate-nut-butter-smoothie";
    const ingredients = [
      { name: "Banana", quantity: "1", product: "" },
      { name: "", quantity: "", product: "" },
      { name: "The Original", quantity: "2 tbsp", product: "the-original" },
      { name: "Cocoa powder", quantity: "", product: "" },
    ];
    ok(updateRecipe(db, slug, values(slug, { ingredients }), productSlugs, who));
    const recipe = readRecipe(db, slug)!;
    expect(recipe.ingredients.status === "verified" && recipe.ingredients.value.map((i) => i.name)).toEqual(["Banana", "The Original", "Cocoa powder"]);
    expect(recipeToValues(recipe).ingredients[2]).toEqual({ name: "Cocoa powder", quantity: "", product: "" });
  });

  it("explains mistakes and saves nothing", () => {
    const slug = "nut-butter-yogurt-bowl";
    const before = readRecipe(db, slug);
    const result = updateRecipe(
      db,
      slug,
      values(slug, {
        title: "",
        description: "",
        categories: " , ",
        prepTimeMinutes: "five",
        instructions: "Stir.\nStir.",
        relatedProducts: ["nope"],
        ingredients: [
          { name: "", quantity: "1 cup", product: "" },
          { name: "Yogurt", quantity: "1 cup", product: "missing" },
          { name: "Honey", quantity: "", product: "" },
          { name: "honey", quantity: "1 tsp", product: "" },
        ],
      }),
      productSlugs,
      who,
    );
    expect(!result.ok && Object.keys(result.errors).sort()).toEqual(
      ["categories", "description", "ingredient.0", "ingredient.1", "ingredients", "instructions", "prepTimeMinutes", "relatedProducts", "title"].sort(),
    );
    expect(readRecipe(db, slug)).toEqual(before);
  });

  it("records hiding and showing; an unchanged save records nothing", () => {
    const slug = "nut-butter-yogurt-bowl";
    expect(ok(updateRecipe(db, slug, values(slug), productSlugs, who))).toEqual({ changed: false });
    ok(updateRecipe(db, slug, values(slug, { status: "draft" }), productSlugs, who));
    ok(updateRecipe(db, slug, values(slug, { status: "published" }), productSlugs, who));
    expect(recipeHistory(db, slug).map((r) => r.reason).slice(0, 2)).toEqual(["Shown on the site.", "Hidden from the site."]);
  });
});

describe("new recipes", () => {
  it("start hidden with nothing confirmed, at the end of the list", () => {
    const slug = ok(createRecipe(db, { title: "Banana Bites", slug: "", category: "Snacks", description: "Banana coins with The Original." }, who));
    expect(slug).toBe("banana-bites");
    const recipe = readRecipe(db, slug)!;
    expect(recipe).toMatchObject({ status: "draft", categories: ["Snacks"], featuredImage: { kind: "placeholder", label: "Banana Bites" } });
    expect(missingForComplete(recipe)).toEqual(["ingredients", "steps", "prep time", "servings"]);
    expect(readRecipes(db).at(-1)?.slug).toBe(slug);
  });

  it("refuse taken, reserved and badly formed web addresses", () => {
    const base = { title: "X", category: "Snacks", description: "x" };
    const slugError = (slug: string) => {
      const r = createRecipe(db, { ...base, slug }, who);
      return !r.ok && r.errors.slug;
    };
    expect(slugError("blueberry-muffin-smoothie")).toMatch(/used by another recipe/);
    expect(slugError("new")).toMatch(/reserved/);
    expect(slugError("Banana Bites")).toMatch(/lowercase/);
  });

  it("only a recipe never shown, and not linked from a product, can be deleted; its address stays taken", () => {
    expect(deleteProblem(db, "nut-butter-yogurt-bowl")).toMatch(/has been on the site/);
    const slug = ok(createRecipe(db, { title: "Banana Bites", slug: "", category: "Snacks", description: "x" }, who));
    // A product draft links to it: refused.
    saveDraft(db, { ...readProduct(db, "the-original")!, relatedRecipes: ["blueberry-muffin-smoothie", slug] }, who);
    expect(deleteProblem(db, slug)).toBe("The Original links to this recipe. Remove the link on the product first.");
    db.prepare("DELETE FROM product_drafts").run();
    deleteRecipe(db, slug, who);
    expect(readRecipe(db, slug)).toBeNull();
    expect(recipeHistory(db, slug)[0].reason).toMatch(/Deleted/);
    const again = createRecipe(db, { title: "Banana Bites", slug: "", category: "Snacks", description: "x" }, who);
    expect(!again.ok && again.errors.slug).toMatch(/used by another recipe/);
  });

  it("once shown, even if hidden again, a recipe can't be deleted", () => {
    const slug = ok(createRecipe(db, { title: "Banana Bites", slug: "", category: "Snacks", description: "x" }, who));
    ok(updateRecipe(db, slug, values(slug, { status: "published" }), productSlugs, who));
    ok(updateRecipe(db, slug, values(slug, { status: "draft" }), productSlugs, who));
    expect(() => deleteRecipe(db, slug, who)).toThrow("Hide it instead.");
  });
});

describe("photos and links", () => {
  it("sets, re-describes and removes the photo; the placeholder follows the title", () => {
    const slug = "nut-butter-yogurt-bowl";
    const image = { kind: "image" as const, src: "/media/0123456789abcdef0123456789abcdef.jpg", alt: "A yogurt bowl", width: 1200, height: 1500 };
    setRecipePhoto(db, slug, image, who);
    expect(readRecipe(db, slug)!.featuredImage).toEqual(image);
    setRecipePhoto(db, slug, { ...image, alt: "A yogurt bowl with berries" }, who);
    setRecipePhoto(db, slug, null, who);
    expect(readRecipe(db, slug)!.featuredImage).toMatchObject({ kind: "placeholder", label: "Nut Butter Yogurt Bowl" });
    expect(recipeHistory(db, slug).slice(0, 3).map((r) => r.reason)).toEqual(["Photo removed.", "Photo description changed.", "Photo added."]);
    // A photo stays through edits; a placeholder is relabelled.
    setRecipePhoto(db, slug, image, who);
    ok(updateRecipe(db, slug, values(slug, { title: "Yogurt Bowl" }), productSlugs, who));
    expect(readRecipe(db, slug)!.featuredImage).toEqual(image);
  });

  it("knows which product pages show a recipe", () => {
    expect(productsLinkingTo(db, "blueberry-muffin-smoothie")).toEqual(["the-original"]);
  });

  it("the database refuses to rewrite recipe history", () => {
    expect(() => db.prepare("DELETE FROM recipe_revisions").run()).toThrow("append-only");
  });
});
