import { type Product, product as productSchema } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import { ADMIN_CHANGED_BY_PREFIX, readProduct } from "@/lib/db/product-store";
import { placeholderFor } from "./product-editor";

/**
 * Creating and deleting products in the admin area.
 *
 * A new product starts hidden, "coming soon", with every label and safety
 * fact unconfirmed and no sign-offs, so it can't appear on the site (let
 * alone for sale) until someone fills it in and publishes it. Its web
 * address and SKU are fixed from the start: links and labels depend on them.
 *
 * Only a product that has never been published can be deleted. Its history
 * stays (product_revisions is append-only), so its web address stays taken.
 */

export type NewProductInput = {
  name: string;
  /** Blank: made from the name. */
  slug: string;
  category: string;
  /** Blank: made from the web address and size. */
  sku: string;
  sizeLabel: string;
  netWeightGrams: string;
  /** Slug of a product to copy descriptions and (unconfirmed) facts from, or "". */
  copyFrom: string;
};

export type NewProductField = "name" | "slug" | "category" | "sku" | "sizeLabel" | "netWeightGrams" | "copyFrom";
export type NewProductErrors = Partial<Record<NewProductField, string>>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKU = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
/** Paths under /admin/products that aren't products. */
const RESERVED_SLUGS = new Set(["new"]);

/** "Honey & Cinnamon!" → "honey-cinnamon". Apostrophes vanish rather than splitting words ("Bo’s" → "bos"). */
export const slugFromName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

/** "honey-cinnamon", 113 g → "BOS-HONEY-CINNAMON-4OZ". */
export const skuFor = (slug: string, grams: number) =>
  `BOS-${slug.toUpperCase()}${grams > 0 ? `-${Math.max(1, Math.round(grams / 28.3495))}OZ` : ""}`;

type Clean = { name: string; slug: string; category: string; sku: string; sizeLabel: string; grams: number; copyFrom: string };

/** Trims and fills in the blanks that can be worked out. */
function clean(input: NewProductInput): Clean {
  const name = input.name.trim();
  const grams = Number(input.netWeightGrams.trim());
  const slug = input.slug.trim().toLowerCase() || slugFromName(name);
  const sku = input.sku.trim().toUpperCase() || (slug ? skuFor(slug, Number.isFinite(grams) ? grams : 0) : "");
  return { name, slug, category: input.category.trim(), sku, sizeLabel: input.sizeLabel.trim(), grams, copyFrom: input.copyFrom.trim() };
}

/** Everything wrong with the input, by field. Empty when it can be created. */
export function newProductErrors(db: DB, input: NewProductInput): NewProductErrors {
  const c = clean(input);
  const errors: NewProductErrors = {};
  if (!c.name) errors.name = "Name is required.";
  else if (c.name.length > 80) errors.name = "Keep the name to 80 characters or fewer.";

  if (!c.slug) errors.slug = "Enter a web address, using letters and numbers.";
  else if (!SLUG.test(c.slug) || c.slug.length > 60) {
    errors.slug = "Use lowercase letters, numbers and single dashes, e.g. honey-cinnamon (60 characters at most).";
  } else if (RESERVED_SLUGS.has(c.slug)) errors.slug = `“${c.slug}” is reserved. Choose another web address.`;
  else if (db.prepare("SELECT 1 FROM products WHERE slug = ?").get(c.slug)) errors.slug = "Another product already uses this web address.";
  else if (db.prepare("SELECT 1 FROM product_revisions WHERE slug = ? LIMIT 1").get(c.slug)) {
    errors.slug = "This web address was used by a product that was deleted. Choose another.";
  }

  if (!c.category) errors.category = "Category is required, e.g. Mixed Nut Butter.";
  else if (c.category.length > 60) errors.category = "Keep the category to 60 characters or fewer.";

  if (!c.sku) errors.sku = "SKU is required.";
  else if (!SKU.test(c.sku) || c.sku.length > 40) errors.sku = "Use capital letters, numbers and single dashes, e.g. BOS-HONEY-4OZ.";
  else if (db.prepare("SELECT 1 FROM product_skus WHERE sku = ?").get(c.sku)) errors.sku = "Another product already uses this SKU.";

  if (!c.sizeLabel) errors.sizeLabel = "Size is required, as printed on the jar, e.g. 4 oz (113 g).";
  else if (c.sizeLabel.length > 40) errors.sizeLabel = "Keep the size to 40 characters or fewer.";
  if (!Number.isFinite(c.grams) || c.grams <= 0 || c.grams > 10_000) errors.netWeightGrams = "Enter the net weight in grams, e.g. 113.";

  if (c.copyFrom && !readProduct(db, c.copyFrom)) errors.copyFrom = "That product doesn’t exist.";
  return errors;
}

/** A fact's value kept as an unconfirmed working copy, so it can be checked rather than retyped. */
function unconfirmed<T>(fact: { status: "verified"; value: T } | { status: "pending"; note: string; draft?: T }, from: string) {
  const draft = fact.status === "verified" ? fact.value : fact.draft;
  return { status: "pending" as const, note: `Copied from ${from}: confirm for this product`, ...(draft !== undefined && { draft }) };
}

const notYet = { status: "pending" as const, note: "Not confirmed yet" };

/** The new product's document. Throws if the input has errors (check `newProductErrors` first). */
export function buildNewProduct(input: NewProductInput, base: Product | null): Product {
  const c = clean(input);
  const shell = { slug: c.slug, name: c.name, category: c.category } as Product;
  return productSchema.parse({
    slug: c.slug,
    status: "draft",
    name: c.name,
    category: c.category,
    shortDescription: base?.shortDescription ?? "",
    description: base ? [...base.description] : [""],
    // Featured ingredients describe a particular recipe, so they're not copied: tick them on the edit page.
    featuredIngredients: [],
    ingredients: base ? unconfirmed(base.ingredients, base.name) : notYet,
    allergens: base ? unconfirmed(base.allergens, base.name) : notYet,
    nutrition: base ? unconfirmed(base.nutrition, base.name) : notYet,
    storage: base ? unconfirmed(base.storage, base.name) : notYet,
    tcs: base ? unconfirmed(base.tcs, base.name) : notYet,
    review: { label: false, safety: false },
    suggestedUses: base ? [...base.suggestedUses] : [],
    images: [placeholderFor(shell)],
    variants: [
      {
        sku: c.sku,
        sizeLabel: c.sizeLabel,
        netWeightGrams: c.grams,
        price: base?.variants[0] ? unconfirmed(base.variants[0].price, base.name) : { status: "pending", note: "Not priced" },
        inventory: { tracked: false },
      },
    ],
    availability: "coming-soon",
    relatedRecipes: [],
    seo: {},
  });
}

/** Creates the product (hidden), at the end of the list, with a first revision. Returns its slug. */
export function createProduct(db: DB, input: NewProductInput, options: { username: string; now?: Date }): string {
  return db.transaction(() => {
    const errors = newProductErrors(db, input);
    if (Object.keys(errors).length > 0) throw new Error(Object.values(errors).join(" "));
    const base = input.copyFrom.trim() ? readProduct(db, input.copyFrom.trim()) : null;
    const p = buildNewProduct(input, base);
    const document = JSON.stringify(p);
    const at = (options.now ?? new Date()).toISOString();
    const sort = (db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM products").pluck().get() as number) ?? 0;
    db.prepare("INSERT INTO products (slug, status, sort_order, document, updated_at) VALUES (?, ?, ?, ?, ?)").run(
      p.slug,
      p.status,
      sort,
      document,
      at,
    );
    db.prepare("INSERT INTO product_skus (sku, slug) VALUES (?, ?)").run(p.variants[0].sku, p.slug);
    db.prepare("INSERT INTO product_revisions (slug, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)").run(
      p.slug,
      document,
      at,
      `${ADMIN_CHANGED_BY_PREFIX}${options.username}`,
      base ? `Created in the admin area, starting from ${base.name}.` : "Created in the admin area.",
    );
    return p.slug;
  })();
}

/** True if the product has ever been live on the site (now, or in any past version). */
export function everPublished(db: DB, slug: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM products WHERE slug = ? AND status = 'published'
         UNION ALL SELECT 1 FROM product_revisions WHERE slug = ? AND json_extract(document, '$.status') = 'published' LIMIT 1`,
      )
      .get(slug, slug),
  );
}

/**
 * Deletes a product that has never been published, with its draft. The
 * deletion is recorded in its history, which is kept; photos stay on disk
 * (npm run db:media-unused reports them once nothing uses them).
 */
export function deleteProduct(db: DB, slug: string, options: { username: string; now?: Date }): void {
  db.transaction(() => {
    const live = readProduct(db, slug);
    if (!live) throw new Error("That product doesn’t exist.");
    if (everPublished(db, slug)) {
      throw new Error("This product has been on the site, so it can’t be deleted. Hide it or mark it discontinued instead.");
    }
    db.prepare("INSERT INTO product_revisions (slug, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)").run(
      slug,
      JSON.stringify(live),
      (options.now ?? new Date()).toISOString(),
      `${ADMIN_CHANGED_BY_PREFIX}${options.username}`,
      "Deleted in the admin area (it was never published).",
    );
    // Drafts, SKUs and QR codes go with it (ON DELETE CASCADE).
    db.prepare("DELETE FROM products WHERE slug = ?").run(slug);
  })();
}
