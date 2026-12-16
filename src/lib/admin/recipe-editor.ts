import { type ImageAsset, type Recipe, recipe as recipeSchema } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import type { Change } from "@/lib/db/market-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import { readRecipe, recipeEverShown, recipeSlugTaken, removeRecipe, writeRecipe } from "@/lib/db/recipe-store";
import { slugFromName } from "./product-create";

/**
 * Editing recipes in /admin. Saves go straight to the site (no drafts:
 * recipes carry no label or safety sign-offs). Pending and verified keep
 * their meaning: a field filled in here is confirmed; a blank one stays
 * "not confirmed yet" and the site shows it as coming soon, never guessed.
 */

export type IngredientRow = { quantity: string; name: string; product: string };
export type RecipeValues = {
  title: string;
  description: string;
  categories: string;
  status: string;
  prepTimeMinutes: string;
  servings: string;
  instructions: string;
  relatedProducts: string[];
  ingredients: IngredientRow[];
};
export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };
type Who = { username: string; now?: Date };

const change = (who: Who, reason: string): Change => ({
  changedBy: `${ADMIN_CHANGED_BY_PREFIX}${who.username}`,
  reason,
  at: (who.now ?? new Date()).toISOString(),
});

export const MAX_INGREDIENTS = 40;
const MAX_STEPS = 30;
const RESERVED_SLUGS = new Set(["new"]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Verifiable<T> = { status: "verified"; value: T } | { status: "pending"; note: string; draft?: T };
/** Keeps an earlier "not confirmed" note when a field is still blank. */
const stillPending = <T>(before: Verifiable<T> | undefined, fallback: string): Verifiable<T> =>
  before?.status === "pending" ? { status: "pending", note: before.note } : { status: "pending", note: fallback };

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

export function recipeToValues(r: Recipe): RecipeValues {
  return {
    title: r.title,
    description: r.description,
    categories: r.categories.join(", "),
    status: r.status,
    prepTimeMinutes: r.prepTimeMinutes.status === "verified" ? String(r.prepTimeMinutes.value) : "",
    servings: r.servings.status === "verified" ? r.servings.value : "",
    instructions: r.instructions.status === "verified" ? r.instructions.value.join("\n") : "",
    relatedProducts: [...r.relatedProducts],
    ingredients:
      r.ingredients.status === "verified"
        ? r.ingredients.value.map((i) => ({
            name: i.name,
            quantity: i.quantity.status === "verified" ? i.quantity.value : "",
            product: i.productSlug ?? "",
          }))
        : [],
  };
}

/** What still keeps the recipe from being complete, in plain words. */
export function missingForComplete(r: Recipe): string[] {
  const missing: string[] = [];
  if (r.ingredients.status !== "verified") missing.push("ingredients");
  else if (r.ingredients.value.some((i) => i.quantity.status !== "verified")) missing.push("some quantities");
  if (r.instructions.status !== "verified") missing.push("steps");
  if (r.prepTimeMinutes.status !== "verified") missing.push("prep time");
  if (r.servings.status !== "verified") missing.push("servings");
  return missing;
}

/** Checks the edit form against `base` (the recipe being edited). */
export function recipeFromValues(base: Recipe, v: RecipeValues, productSlugs: string[]): Result<Recipe> {
  const errors: Errors = {};
  const title = v.title.trim();
  if (!title) errors.title = "Title is required.";
  else if (title.length > 80) errors.title = "Keep the title to 80 characters or fewer.";
  const description = v.description.trim();
  if (!description) errors.description = "Description is required: it’s shown on the recipe card and in search results.";
  else if (description.length > 300) errors.description = "Keep the description to 300 characters or fewer.";
  const categories = [...new Set(v.categories.split(",").map((c) => c.trim()).filter(Boolean))];
  if (categories.length === 0) errors.categories = "Give at least one category, e.g. Smoothies.";
  else if (categories.length > 5 || categories.some((c) => c.length > 30)) {
    errors.categories = "Up to 5 categories, separated by commas, each 30 characters or fewer.";
  }

  const minutesText = v.prepTimeMinutes.trim();
  const minutes = Number(minutesText);
  if (minutesText && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
    errors.prepTimeMinutes = "Enter whole minutes, e.g. 5.";
  }
  const servings = v.servings.trim();
  if (servings.length > 40) errors.servings = "Keep it to 40 characters or fewer.";

  const steps = lines(v.instructions);
  if (steps.length > MAX_STEPS) errors.instructions = `Up to ${MAX_STEPS} steps.`;
  else if (steps.some((s) => s.length > 600)) errors.instructions = "Keep each step to 600 characters or fewer.";
  else if (new Set(steps).size !== steps.length) errors.instructions = "Two steps are the same. Remove one or reword it.";

  const rows = v.ingredients
    .map((r) => ({ name: r.name.trim(), quantity: r.quantity.trim(), product: r.product.trim() }))
    .filter((r) => r.name || r.quantity);
  if (rows.length > MAX_INGREDIENTS) errors.ingredients = `Up to ${MAX_INGREDIENTS} ingredients.`;
  rows.forEach((r, i) => {
    if (!r.name) errors[`ingredient.${i}`] = "Ingredient line " + (i + 1) + " has a quantity but no ingredient.";
    else if (r.name.length > 80 || r.quantity.length > 40) errors[`ingredient.${i}`] = `Ingredient line ${i + 1} is too long.`;
    else if (r.product && !productSlugs.includes(r.product)) errors[`ingredient.${i}`] = `Ingredient line ${i + 1} links to a product that doesn’t exist.`;
  });
  const names = rows.map((r) => r.name.toLowerCase());
  const twice = names.find((n, i) => n && names.indexOf(n) !== i);
  if (twice) errors.ingredients = `“${rows[names.indexOf(twice)].name}” is listed twice.`;

  const related = [...new Set(v.relatedProducts)];
  if (related.some((s) => !productSlugs.includes(s))) errors.relatedProducts = "Choose products from the list.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  // Quantities: a filled one is confirmed; a blank one stays (or becomes) "not confirmed".
  const beforeLines = base.ingredients.status === "verified" ? base.ingredients.value : [];
  const ingredients: Recipe["ingredients"] =
    rows.length > 0
      ? {
          status: "verified",
          value: rows.map((r) => {
            const before = beforeLines.find((b) => b.name.toLowerCase() === r.name.toLowerCase());
            return {
              name: r.name,
              quantity: r.quantity
                ? { status: "verified" as const, value: r.quantity }
                : stillPending<string>(before?.quantity, "Quantity to be confirmed"),
              ...(r.product && { productSlug: r.product }),
            };
          }),
        }
      : stillPending(base.ingredients, "Ingredient list to be supplied");

  const recipe: Recipe = {
    ...base,
    title,
    description,
    categories,
    status: v.status === "draft" ? "draft" : "published",
    ingredients,
    instructions: steps.length > 0 ? { status: "verified", value: steps } : stillPending(base.instructions, "Steps to be supplied"),
    prepTimeMinutes: minutesText ? { status: "verified", value: minutes } : stillPending(base.prepTimeMinutes, "To be confirmed"),
    servings: servings ? { status: "verified", value: servings } : stillPending(base.servings, "To be confirmed"),
    relatedProducts: related,
  };
  // A placeholder photo is labelled with the title: relabel it when the title changes.
  if (recipe.featuredImage.kind === "placeholder" && title !== base.title) recipe.featuredImage = placeholderFor(title);
  return { ok: true, value: recipeSchema.parse(recipe) };
}

const same = (a: Recipe, b: Recipe) => JSON.stringify(recipeSchema.parse(a)) === JSON.stringify(recipeSchema.parse(b));

export function updateRecipe(db: DB, slug: string, values: RecipeValues, productSlugs: string[], who: Who): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = readRecipe(db, slug);
    if (!existing) return { ok: false, errors: { form: "There is no such recipe." } };
    const checked = recipeFromValues(existing, values, productSlugs);
    if (!checked.ok) return checked;
    if (same(checked.value, existing)) return { ok: true, value: { changed: false } };
    const reason =
      checked.value.status !== existing.status
        ? checked.value.status === "draft"
          ? "Hidden from the site."
          : "Shown on the site."
        : "Edited in the admin area.";
    writeRecipe(db, checked.value, change(who, reason));
    return { ok: true, value: { changed: true } };
  })();
}

export const placeholderFor = (title: string): ImageAsset => ({
  kind: "placeholder",
  label: title,
  needed: `Recipe photograph: ${title}`,
  aspect: "portrait",
});

export type NewRecipeInput = { title: string; slug: string; category: string; description: string };

/** Creates a hidden recipe with nothing confirmed yet. Returns its web address (slug). */
export function createRecipe(db: DB, input: NewRecipeInput, who: Who): Result<string> {
  const errors: Errors = {};
  const title = input.title.trim();
  if (!title) errors.title = "Title is required.";
  else if (title.length > 80) errors.title = "Keep the title to 80 characters or fewer.";
  const slug = input.slug.trim().toLowerCase() || slugFromName(title);
  if (!slug) errors.slug = "Enter a web address, using letters and numbers.";
  else if (!SLUG.test(slug) || slug.length > 60) errors.slug = "Use lowercase letters, numbers and single dashes, e.g. banana-smoothie (60 at most).";
  else if (RESERVED_SLUGS.has(slug)) errors.slug = `“${slug}” is reserved. Choose another web address.`;
  else if (recipeSlugTaken(db, slug)) errors.slug = "This web address is, or was, used by another recipe. Choose another.";
  const category = input.category.trim();
  if (!category) errors.category = "Give a category, e.g. Smoothies.";
  else if (category.length > 30) errors.category = "Keep the category to 30 characters or fewer.";
  const description = input.description.trim();
  if (!description) errors.description = "Description is required.";
  else if (description.length > 300) errors.description = "Keep the description to 300 characters or fewer.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return db.transaction((): Result<string> => {
    writeRecipe(
      db,
      {
        slug,
        status: "draft",
        title,
        description,
        categories: [category],
        featuredImage: placeholderFor(title),
        ingredients: { status: "pending", note: "Ingredient list to be supplied" },
        instructions: { status: "pending", note: "Steps to be supplied" },
        prepTimeMinutes: { status: "pending", note: "To be confirmed" },
        servings: { status: "pending", note: "To be confirmed" },
        relatedProducts: [],
      },
      change(who, "Created in the admin area."),
    );
    return { ok: true, value: slug };
  })();
}

/** Why the recipe can't be deleted, or null if it can. */
export function deleteProblem(db: DB, slug: string): string | null {
  if (recipeEverShown(db, slug)) return "This recipe has been on the site, so it can’t be deleted. Hide it instead.";
  const linked = db
    .prepare(
      `SELECT DISTINCT json_extract(document, '$.name') FROM (
         SELECT document FROM products UNION ALL SELECT document FROM product_drafts
       ) WHERE EXISTS (SELECT 1 FROM json_each(json_extract(document, '$.relatedRecipes')) WHERE value = ?)`,
    )
    .pluck()
    .all(slug) as string[];
  if (linked.length > 0) return `${linked.join(", ")} links to this recipe. Remove the link on the product first.`;
  return null;
}

export function deleteRecipe(db: DB, slug: string, who: Who): void {
  db.transaction(() => {
    const problem = deleteProblem(db, slug);
    if (problem) throw new Error(problem);
    removeRecipe(db, slug, change(who, "Deleted in the admin area (it was never on the site)."));
  })();
}

/** Sets the recipe's photo (or, with null, puts the placeholder back). */
export function setRecipePhoto(db: DB, slug: string, image: Extract<ImageAsset, { kind: "image" }> | null, who: Who): void {
  db.transaction(() => {
    const existing = readRecipe(db, slug);
    if (!existing) throw new Error("There is no such recipe.");
    const featuredImage = image ?? placeholderFor(existing.title);
    const reason = image
      ? existing.featuredImage.kind === "image" && existing.featuredImage.src === image.src
        ? "Photo description changed."
        : "Photo added."
      : "Photo removed.";
    writeRecipe(db, { ...existing, featuredImage }, change(who, reason));
  })();
}

/** Product slugs whose pages show this recipe (so they're rebuilt after a change). */
export const productsLinkingTo = (db: DB, slug: string) =>
  db
    .prepare(
      `SELECT slug FROM products WHERE EXISTS (
         SELECT 1 FROM json_each(json_extract(document, '$.relatedRecipes')) WHERE value = ?)`,
    )
    .pluck()
    .all(slug) as string[];

