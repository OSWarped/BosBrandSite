import { z } from "zod";
import { type Product, product as productSchema } from "../../content/schema";
import type { DB } from "./database";

/**
 * Products in the database. Every document is validated with the same Zod
 * schema as src/content/products.ts, on the way in and on the way out, so
 * the database can never hold (or serve) a product the files couldn't.
 */

const products = z.array(productSchema);

/** Stable text form of a validated product (Zod output has a fixed key order). */
const serialize = (p: Product) => JSON.stringify(p);

type Row = { slug: string; status: string; sort_order: number; document: string };

/** All products in display order, validated. Throws if any row is invalid. */
export function readProducts(db: DB): Product[] {
  const rows = db.prepare("SELECT slug, status, sort_order, document FROM products ORDER BY sort_order, slug").all() as Row[];
  return rows.map((row) => {
    const parsed = productSchema.safeParse(JSON.parse(row.document));
    if (!parsed.success) {
      throw new Error(`Product "${row.slug}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
    }
    if (parsed.data.slug !== row.slug || parsed.data.status !== row.status) {
      throw new Error(`Product "${row.slug}" in the database doesn't match its own slug or status columns`);
    }
    return parsed.data;
  });
}

export class ImportConflictError extends Error {
  constructor(public readonly slugs: string[]) {
    super(
      `These products already exist in the database with different content: ${slugs.join(", ")}. ` +
        "Nothing was imported. Pass --replace to overwrite them (each change is kept in product_revisions).",
    );
  }
}

export type ImportResult = {
  inserted: string[];
  updated: string[];
  unchanged: string[];
  /** In the database but not in the import. Left untouched. */
  onlyInDatabase: string[];
};

/**
 * Copies products into the database (e.g. from src/content/products.ts).
 * Safe to repeat: identical products are left alone. A product whose stored
 * content differs is a conflict unless `replace` is set. Every insert or
 * change adds a product_revisions entry. All or nothing.
 */
export function importProducts(
  db: DB,
  input: unknown,
  options: { replace?: boolean; changedBy: string; reason: string; now?: Date },
): ImportResult {
  const incoming = products.parse(input);
  assertUnique(incoming);

  const stored = new Map(
    (db.prepare("SELECT slug, sort_order, document FROM products").all() as Row[]).map((r) => [r.slug, r]),
  );
  const result: ImportResult = { inserted: [], updated: [], unchanged: [], onlyInDatabase: [] };
  const conflicts: string[] = [];
  for (const p of incoming) {
    const row = stored.get(p.slug);
    if (!row) result.inserted.push(p.slug);
    else if (row.document === serialize(p)) result.unchanged.push(p.slug);
    else if (options.replace) result.updated.push(p.slug);
    else conflicts.push(p.slug);
  }
  if (conflicts.length > 0) throw new ImportConflictError(conflicts);
  const incomingSlugs = new Set(incoming.map((p) => p.slug));
  result.onlyInDatabase = [...stored.keys()].filter((slug) => !incomingSlugs.has(slug));

  const at = (options.now ?? new Date()).toISOString();
  const upsert = db.prepare(`
    INSERT INTO products (slug, status, sort_order, document, updated_at) VALUES (@slug, @status, @sort, @document, @at)
    ON CONFLICT (slug) DO UPDATE SET status = excluded.status, sort_order = excluded.sort_order,
      document = excluded.document, updated_at = excluded.updated_at`);
  const setOrder = db.prepare("UPDATE products SET sort_order = ? WHERE slug = ?");
  const clearSkus = db.prepare("DELETE FROM product_skus WHERE slug = ?");
  const clearQr = db.prepare("DELETE FROM product_qr_codes WHERE slug = ?");
  const addSku = db.prepare("INSERT INTO product_skus (sku, slug) VALUES (?, ?)");
  const addQr = db.prepare("INSERT INTO product_qr_codes (code, slug) VALUES (?, ?)");
  const revise = db.prepare(
    "INSERT INTO product_revisions (slug, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)",
  );

  db.transaction(() => {
    incoming.forEach((p, sort) => {
      if (result.unchanged.includes(p.slug)) {
        setOrder.run(sort, p.slug);
        return;
      }
      const document = serialize(p);
      upsert.run({ slug: p.slug, status: p.status, sort, document, at });
      clearSkus.run(p.slug);
      clearQr.run(p.slug);
      for (const variant of p.variants) addSku.run(variant.sku, p.slug);
      if (p.qrCode) addQr.run(p.qrCode, p.slug);
      revise.run(p.slug, document, at, options.changedBy, options.reason);
    });
  })();
  return result;
}

function assertUnique(items: Product[]) {
  const seen = { slug: new Set<string>(), sku: new Set<string>(), qr: new Set<string>() };
  const once = (kind: keyof typeof seen, value: string) => {
    if (seen[kind].has(value)) throw new Error(`Duplicate ${kind} "${value}" in the products being imported`);
    seen[kind].add(value);
  };
  for (const p of items) {
    once("slug", p.slug);
    for (const v of p.variants) once("sku", v.sku);
    if (p.qrCode) once("qr", p.qrCode);
  }
}

export type Revision = { id: number; slug: string; changedAt: string; changedBy: string; reason: string };

export function listRevisions(db: DB, slug: string): Revision[] {
  return db
    .prepare(
      "SELECT id, slug, changed_at AS changedAt, changed_by AS changedBy, reason FROM product_revisions WHERE slug = ? ORDER BY id",
    )
    .all(slug) as Revision[];
}
