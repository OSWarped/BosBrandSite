/**
 * Versioned database migrations, applied in order by `npm run db:migrate`
 * (see database.ts). Rules:
 * - Never edit or reorder a migration once it has run anywhere: add a new one.
 * - Only add (tables, columns, indexes). A code rollback runs older code
 *   against the newer database, so nothing it reads may disappear.
 */
export type Migration = { version: number; name: string; sql: string };

export const migrations: Migration[] = [
  {
    version: 1,
    name: "products",
    sql: `
      -- One row per product. The document is the whole product exactly as
      -- src/content/schema.ts describes it, so pending/verified values and
      -- label review flags keep their meaning. It is validated on every read.
      CREATE TABLE products (
        slug TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('published', 'draft')),
        sort_order INTEGER NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;

      -- Uniqueness the database itself enforces across products.
      CREATE TABLE product_skus (
        sku TEXT PRIMARY KEY,
        slug TEXT NOT NULL REFERENCES products (slug) ON DELETE CASCADE
      ) STRICT;
      CREATE TABLE product_qr_codes (
        code TEXT PRIMARY KEY,
        slug TEXT NOT NULL REFERENCES products (slug) ON DELETE CASCADE
      ) STRICT;

      -- Append-only history: every document a product has had, who saved it and why.
      CREATE TABLE product_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX product_revisions_by_slug ON product_revisions (slug, id);
      CREATE TRIGGER product_revisions_no_update BEFORE UPDATE ON product_revisions
      BEGIN SELECT RAISE(ABORT, 'product_revisions is append-only'); END;
      CREATE TRIGGER product_revisions_no_delete BEFORE DELETE ON product_revisions
      BEGIN SELECT RAISE(ABORT, 'product_revisions is append-only'); END;
    `,
  },
];

export const LATEST_SCHEMA_VERSION = migrations.at(-1)!.version;
