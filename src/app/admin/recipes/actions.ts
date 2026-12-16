"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { altProblem } from "@/lib/admin/product-editor";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import {
  type Errors,
  MAX_INGREDIENTS,
  type RecipeValues,
  createRecipe,
  deleteRecipe,
  productsLinkingTo,
  setRecipePhoto,
  updateRecipe,
} from "@/lib/admin/recipe-editor";
import { readProducts } from "@/lib/db/product-store";
import { readRecipe } from "@/lib/db/recipe-store";
import { RECIPES_CACHE_TAG } from "@/lib/recipes";

/**
 * Recipe actions. Each checks the session itself. Saves go straight to the
 * site: the recipes cache is refreshed and the affected pages rebuilt.
 */

export type RecipeState = { status: "idle" | "saved" | "error"; message?: string; errors?: Errors; values?: RecipeValues; version: number };
export type NewRecipeState = { message?: string; errors?: Errors; values?: Record<string, string> };
export type DeleteState = { error?: string };

const text = (data: FormData, key: string, max = 4000) => String(data.get(key) ?? "").slice(0, max);

function readValues(data: FormData): RecipeValues {
  const count = Math.min(Number(data.get("ingredientCount")) || 0, MAX_INGREDIENTS + 5);
  return {
    title: text(data, "title", 200),
    description: text(data, "description", 600),
    categories: text(data, "categories", 300),
    status: text(data, "status", 20),
    prepTimeMinutes: text(data, "prepTimeMinutes", 20),
    servings: text(data, "servings", 100),
    instructions: text(data, "instructions", 20_000),
    relatedProducts: data.getAll("relatedProducts").map(String).slice(0, 20),
    ingredients: Array.from({ length: count }, (_, i) => ({
      name: text(data, `ingredient.${i}.name`, 200),
      quantity: text(data, `ingredient.${i}.quantity`, 100),
      product: text(data, `ingredient.${i}.product`, 100),
    })),
  };
}

/** Refreshes recipe data and rebuilds the pages that show this recipe. */
async function publish(slug: string) {
  updateTag(RECIPES_CACHE_TAG);
  refresh();
  const host = (await headers()).get("host");
  const products = productsLinkingTo(getAdminDatabase(), slug).map((p) => `/products/${p}`);
  after(() => rebuildPages(host, ["/recipes", `/recipes/${slug}`, "/sitemap.xml", ...products]));
}

export async function saveRecipeAction(slug: string, previous: RecipeState, data: FormData): Promise<RecipeState> {
  const admin = await requireAdmin();
  const db = getAdminDatabase();
  const values = readValues(data);
  const productSlugs = readProducts(db).map((p) => p.slug);
  const result = updateRecipe(db, slug, values, productSlugs, { username: admin.username });
  const version = previous.version + 1;
  if (!result.ok) return { status: "error", message: result.errors.form ?? "Some fields need attention.", errors: result.errors, values, version };
  if (!result.value.changed) return { status: "saved", message: "No changes to save.", version };
  await publish(slug);
  return { status: "saved", message: "Saved. The recipe page shows the change within a few seconds.", version };
}

export async function createRecipeAction(_previous: NewRecipeState, data: FormData): Promise<NewRecipeState> {
  const admin = await requireAdmin();
  const values = { title: text(data, "title", 200), slug: text(data, "slug", 100), category: text(data, "category", 100), description: text(data, "description", 600) };
  const result = createRecipe(getAdminDatabase(), values, { username: admin.username });
  if (!result.ok) return { message: "Some fields need attention.", errors: result.errors, values };
  redirect(`/admin/recipes/${result.value}?created=1`);
}

export async function deleteRecipeAction(slug: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const title = readRecipe(db, slug)?.title ?? slug;
  try {
    deleteRecipe(db, slug, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The recipe couldn’t be deleted." };
  }
  redirect(`/admin/recipes?deleted=${encodeURIComponent(title)}`);
}

/** Changes the photo's description, or (alt null) removes the photo. */
export async function changeRecipePhoto(slug: string, alt: string | null): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  const db = getAdminDatabase();
  const recipe = readRecipe(db, slug);
  if (!recipe) return { error: "There is no such recipe." };
  if (alt === null) {
    setRecipePhoto(db, slug, null, { username: admin.username });
  } else {
    if (recipe.featuredImage.kind !== "image") return { error: "There is no photo to describe." };
    const problem = altProblem(alt);
    if (problem) return { error: problem };
    setRecipePhoto(db, slug, { ...recipe.featuredImage, alt: alt.trim() }, { username: admin.username });
  }
  await publish(slug);
  return {};
}
