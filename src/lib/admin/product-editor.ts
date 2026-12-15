import { type Product, product as productSchema } from "@/content/schema";
import { missingForOnlineSale } from "@/lib/commerce/catalog";
import type { DB } from "@/lib/db/database";
import {
  ADMIN_CHANGED_BY_PREFIX,
  currentRevision,
  readProduct,
  readProducts,
  replaceProduct,
  revisionDocument,
  sameProduct,
} from "@/lib/db/product-store";

/**
 * Product editing in /admin: a draft per product, publish rules, publishing
 * and restoring earlier versions. The live product (products table) changes
 * only through publishDraft, which records a revision.
 *
 * Drafts always pass the product schema (the form can't save anything else).
 * The business rules in publishProblems are checked when publishing, and
 * shown on the edit page as a to-do list until then.
 */

export type Draft = { product: Product; baseRevision: number; updatedAt: string; updatedBy: string };

/** What the publish rules need to know about the rest of the content. */
export type ContentContext = { ingredientIds: string[]; recipeSlugs: string[] };

type DraftRow = { document: string; base_revision: number; updated_at: string; updated_by: string };

export function getDraft(db: DB, slug: string): Draft | null {
  const row = db
    .prepare("SELECT document, base_revision, updated_at, updated_by FROM product_drafts WHERE slug = ?")
    .get(slug) as DraftRow | undefined;
  if (!row) return null;
  return {
    product: productSchema.parse(JSON.parse(row.document)),
    baseRevision: row.base_revision,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

/** Slugs that have an unpublished draft. */
export function draftSlugs(db: DB): Set<string> {
  return new Set(db.prepare("SELECT slug FROM product_drafts").pluck().all() as string[]);
}

/**
 * Saves a draft. A new draft starts from the live product's current revision
 * (or, with `restart`, a replaced draft does too). A draft identical to the
 * live product is removed instead: there is nothing to publish.
 * Returns whether a draft now exists.
 */
export function saveDraft(
  db: DB,
  input: Product,
  options: { username: string; now?: Date; restart?: boolean },
): { saved: boolean } {
  const product = productSchema.parse(input);
  const live = readProduct(db, product.slug);
  if (!live) throw new Error(`No product "${product.slug}"`);
  const at = (options.now ?? new Date()).toISOString();
  return db.transaction(() => {
    if (sameProduct(product, live)) {
      db.prepare("DELETE FROM product_drafts WHERE slug = ?").run(product.slug);
      return { saved: false };
    }
    const existing = getDraft(db, product.slug);
    const base = existing && !options.restart ? existing.baseRevision : currentRevision(db, product.slug);
    db.prepare(
      `INSERT INTO product_drafts (slug, document, base_revision, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (slug) DO UPDATE SET document = excluded.document, base_revision = excluded.base_revision,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    ).run(product.slug, JSON.stringify(product), base, at, options.username);
    return { saved: true };
  })();
}

export function discardDraft(db: DB, slug: string): void {
  db.prepare("DELETE FROM product_drafts WHERE slug = ?").run(slug);
}

/**
 * Everything that stops a draft from being published, in plain words.
 * Empty means it can be published. These are the same rules the content
 * tests apply to src/content/products.ts, plus the ones only editing needs.
 */
export function publishProblems(draft: Product, live: Product, others: Product[], context: ContentContext): string[] {
  const problems: string[] = [];

  // Printed on jars and linked from QR codes: never changed here.
  if (draft.slug !== live.slug) problems.push("The product’s web address (slug) can’t be changed.");
  if (draft.qrCode !== live.qrCode) problems.push("The QR code can’t be changed: jars in circulation point to it.");

  // Sizes can be added, not removed: past orders refer to their SKUs.
  const skus = draft.variants.map((v) => v.sku);
  for (const sku of live.variants.map((v) => v.sku)) {
    if (!skus.includes(sku)) problems.push(`The size with SKU ${sku} can’t be removed.`);
  }
  const duplicates = skus.filter((sku, i) => skus.indexOf(sku) !== i);
  for (const sku of new Set(duplicates)) problems.push(`SKU ${sku} is used for more than one size.`);
  for (const other of others) {
    if (other.slug === draft.slug) continue;
    for (const sku of skus) {
      if (other.variants.some((v) => v.sku === sku)) problems.push(`SKU ${sku} already belongs to ${other.name}.`);
    }
  }

  // Unreleased products never appear as available.
  if (draft.status === "published" && draft.availability === "coming-soon") {
    problems.push("A product that is coming soon can’t be shown on the site. Hide it, or change its availability.");
  }

  // "Available online" must be true: complete, approved label information and a confirmed price.
  if (draft.availability === "online") {
    const missing = missingForOnlineSale(draft);
    if (missing.length > 0) problems.push(`To sell online, this still needs: ${missing.join(", ")}.`);
    if (!draft.variants.some((v) => v.price.status === "verified")) {
      problems.push("To sell online, at least one size needs a confirmed price.");
    }
  }

  for (const id of draft.featuredIngredients) {
    if (!context.ingredientIds.includes(id)) problems.push(`Featured ingredient “${id}” doesn’t exist.`);
  }
  for (const slug of draft.relatedRecipes) {
    if (!context.recipeSlugs.includes(slug)) problems.push(`Related recipe “${slug}” doesn’t exist.`);
  }
  return problems;
}

export type PublishResult = { ok: true } | { ok: false; problems: string[] };

/**
 * Publishes a product's draft: checks it, replaces the live product, records
 * a revision ("admin:<username>") and removes the draft. All or nothing.
 */
export function publishDraft(
  db: DB,
  slug: string,
  options: { username: string; reason?: string; now?: Date; context: ContentContext },
): PublishResult {
  return db.transaction((): PublishResult => {
    const draft = getDraft(db, slug);
    const live = readProduct(db, slug);
    if (!draft || !live) return { ok: false, problems: ["There is no draft to publish."] };
    if (draft.baseRevision !== currentRevision(db, slug)) {
      return {
        ok: false,
        problems: [
          "The live product has changed since this draft was started, so publishing it could undo that change. " +
            "Check the history, then discard this draft and make your edits again.",
        ],
      };
    }
    if (sameProduct(draft.product, live)) return { ok: false, problems: ["Nothing to publish: the draft matches the live product."] };
    const problems = publishProblems(draft.product, live, readProducts(db), options.context);
    if (problems.length > 0) return { ok: false, problems };

    replaceProduct(db, draft.product, {
      changedBy: `${ADMIN_CHANGED_BY_PREFIX}${options.username}`,
      reason: options.reason?.trim().slice(0, 500) || "Published from the admin area",
      at: (options.now ?? new Date()).toISOString(),
    });
    discardDraft(db, slug);
    return { ok: true };
  })();
}

/** Makes an earlier version the draft (replacing any draft), ready to preview and publish. */
export function restoreAsDraft(db: DB, slug: string, revisionId: number, options: { username: string; now?: Date }): void {
  const document = revisionDocument(db, slug, revisionId);
  if (document === null) throw new Error("That version doesn’t exist.");
  const parsed = productSchema.safeParse(document);
  if (!parsed.success) throw new Error("That version can’t be restored: it no longer fits the current product format.");
  const live = readProduct(db, slug);
  if (live && sameProduct(parsed.data, live)) throw new Error("That version is the same as the live product.");
  saveDraft(db, parsed.data, { ...options, restart: true });
}
