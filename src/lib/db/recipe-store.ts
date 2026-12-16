import { z } from "zod";
import { type Recipe, recipe as recipeSchema } from "../../content/schema";
import type { DB } from "./database";
import type { Change } from "./market-store";

/**
 * Recipes in the database (migration 6). Every document is validated with
 * the same Zod schema as src/content/recipes.ts, on the way in and out, and
 * every change is recorded in the append-only recipe_revisions table.
 */

const parse = (slug: string, document: string): Recipe => {
  const parsed = recipeSchema.safeParse(JSON.parse(document));
  if (!parsed.success) throw new Error(`Recipe "${slug}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/** All recipes, hidden ones included, in display order. */
export function readRecipes(db: DB): Recipe[] {
  const rows = db.prepare("SELECT slug, document FROM recipes ORDER BY sort_order, slug").all() as { slug: string; document: string }[];
  return rows.map((r) => parse(r.slug, r.document));
}

export function readRecipe(db: DB, slug: string): Recipe | null {
  const document = db.prepare("SELECT document FROM recipes WHERE slug = ?").pluck().get(slug) as string | undefined;
  return document === undefined ? null : parse(slug, document);
}

const revise = (db: DB, slug: string, document: string | null, change: Change) =>
  db
    .prepare("INSERT INTO recipe_revisions (slug, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)")
    .run(slug, document, change.at, change.changedBy, change.reason);

/** Adds (at the end of the list) or replaces a recipe. Call inside a transaction with related writes. */
export function writeRecipe(db: DB, input: Recipe, change: Change): void {
  const r = recipeSchema.parse(input);
  const document = JSON.stringify(r);
  db.prepare(
    `INSERT INTO recipes (slug, status, sort_order, document, updated_at)
       VALUES (?, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM recipes), ?, ?)
     ON CONFLICT (slug) DO UPDATE SET status = excluded.status, document = excluded.document, updated_at = excluded.updated_at`,
  ).run(r.slug, r.status, document, change.at);
  revise(db, r.slug, document, change);
}

/** True if the recipe is, or ever was, shown on the site. */
export function recipeEverShown(db: DB, slug: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM recipes WHERE slug = ? AND status = 'published'
         UNION ALL SELECT 1 FROM recipe_revisions WHERE slug = ? AND json_extract(document, '$.status') = 'published' LIMIT 1`,
      )
      .get(slug, slug),
  );
}

/** True if the web address is, or was, used by a recipe. */
export const recipeSlugTaken = (db: DB, slug: string) =>
  Boolean(db.prepare("SELECT 1 FROM recipes WHERE slug = ? UNION ALL SELECT 1 FROM recipe_revisions WHERE slug = ? LIMIT 1").get(slug, slug));

/** Deletes a recipe. Callers check it may be deleted. Its history is kept, so its web address stays taken. */
export function removeRecipe(db: DB, slug: string, change: Change): void {
  if (!readRecipe(db, slug)) throw new Error(`No recipe "${slug}"`);
  revise(db, slug, null, change);
  db.prepare("DELETE FROM recipes WHERE slug = ?").run(slug);
}

export type RecipeRevision = { id: number; changedAt: string; changedBy: string; reason: string };

export function recipeHistory(db: DB, slug: string, limit = 30): RecipeRevision[] {
  return db
    .prepare(
      `SELECT id, changed_at AS changedAt, changed_by AS changedBy, reason FROM recipe_revisions
       WHERE slug = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(slug, limit) as RecipeRevision[];
}

/**
 * Copies src/content/recipes.ts into a database that has no recipes yet
 * (the database is the master copy after that). Does nothing otherwise.
 */
export function importRecipes(db: DB, recipes: unknown[], change: Change): { imported: boolean; recipes: number } {
  const rs = z.array(recipeSchema).parse(recipes);
  return db.transaction(() => {
    if ((db.prepare("SELECT COUNT(*) FROM recipes").pluck().get() as number) > 0) return { imported: false, recipes: 0 };
    for (const r of rs) writeRecipe(db, r, change);
    return { imported: true, recipes: rs.length };
  })();
}
