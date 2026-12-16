import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { recipes as recipeFiles } from "@/content/recipes";
import { type Recipe, recipe as recipeSchema } from "@/content/schema";
import { getAppDatabase } from "@/lib/db/app-database";
import { readRecipes } from "@/lib/db/recipe-store";

/**
 * The one place recipes are read from. They follow PRODUCT_SOURCE, like
 * markets: src/content/recipes.ts by default, the database (edited in
 * /admin/recipes) with PRODUCT_SOURCE=database. Hidden recipes are filtered
 * in src/lib/content.ts.
 */
export const RECIPES_CACHE_TAG = "recipes";

let fromFiles: Recipe[] | undefined;

/** Every recipe, hidden ones included, straight from the source (not cached). */
export function readAllRecipes(): Recipe[] {
  if (getEnv().PRODUCT_SOURCE === "database") return readRecipes(getAppDatabase());
  fromFiles ??= z.array(recipeSchema).parse(recipeFiles);
  return fromFiles;
}

/** Cached for pages; saving in /admin refreshes it at once with updateTag(RECIPES_CACHE_TAG). */
export async function loadRecipes(): Promise<Recipe[]> {
  "use cache";
  cacheTag(RECIPES_CACHE_TAG);
  cacheLife("hours");
  return readAllRecipes();
}
