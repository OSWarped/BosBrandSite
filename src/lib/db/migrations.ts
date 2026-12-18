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
  {
    version: 2,
    name: "admin accounts",
    sql: `
      -- People who can sign in to /admin. Passwords are stored only as scrypt
      -- hashes. Accounts are created and disabled from the command line.
      CREATE TABLE admin_users (
        id INTEGER PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
        created_at TEXT NOT NULL,
        password_changed_at TEXT NOT NULL
      ) STRICT;

      -- Signed-in sessions. Only a SHA-256 hash of the cookie's token is stored.
      CREATE TABLE admin_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX admin_sessions_by_user ON admin_sessions (user_id);

      -- Every sign-in attempt, for throttling and as a record.
      CREATE TABLE admin_login_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        address TEXT NOT NULL,
        succeeded INTEGER NOT NULL CHECK (succeeded IN (0, 1)),
        at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX admin_login_attempts_recent ON admin_login_attempts (at);
    `,
  },
  {
    version: 3,
    name: "product drafts",
    sql: `
      -- Unpublished edits made in /admin, at most one per product. The live
      -- product (products) changes only when a draft is published.
      -- base_revision is the product_revisions id the draft started from:
      -- publishing is refused if the live product has changed since.
      CREATE TABLE product_drafts (
        slug TEXT PRIMARY KEY REFERENCES products (slug) ON DELETE CASCADE,
        document TEXT NOT NULL CHECK (json_valid(document)),
        base_revision INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 4,
    name: "sign-off log on drafts",
    sql: `
      -- Label and safety sign-offs given, withdrawn or cleared on a draft:
      -- a JSON list of {kind, approved, by, at, why}. Written into the
      -- revision's reason when the draft is published.
      ALTER TABLE product_drafts ADD COLUMN signoffs TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(signoffs));
    `,
  },
  {
    version: 5,
    name: "markets and market dates",
    sql: `
      -- Farmers markets and their dates, edited in /admin. Each document is a
      -- market or event exactly as src/content/schema.ts describes it,
      -- validated on every read. Saves go live directly (no drafts).
      CREATE TABLE markets (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('published', 'draft')),
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;

      -- A market with dates can't be deleted (no ON DELETE CASCADE).
      CREATE TABLE market_events (
        id TEXT PRIMARY KEY,
        market_id TEXT NOT NULL REFERENCES markets (id),
        date TEXT NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX market_events_by_date ON market_events (date, market_id);

      -- Append-only history of every market and date change. document is
      -- null when the record was deleted.
      CREATE TABLE market_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('market', 'event')),
        record_id TEXT NOT NULL,
        market_id TEXT NOT NULL,
        document TEXT CHECK (document IS NULL OR json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX market_revisions_by_market ON market_revisions (market_id, id);
      CREATE TRIGGER market_revisions_no_update BEFORE UPDATE ON market_revisions
      BEGIN SELECT RAISE(ABORT, 'market_revisions is append-only'); END;
      CREATE TRIGGER market_revisions_no_delete BEFORE DELETE ON market_revisions
      BEGIN SELECT RAISE(ABORT, 'market_revisions is append-only'); END;
    `,
  },
  {
    version: 6,
    name: "recipes",
    sql: `
      -- Recipes, edited in /admin. Each document is a recipe exactly as
      -- src/content/schema.ts describes it (pending and verified values
      -- included), validated on every read. Saves go live directly.
      CREATE TABLE recipes (
        slug TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('published', 'draft')),
        sort_order INTEGER NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;

      -- Append-only history of every recipe change. document is null when
      -- the recipe was deleted.
      CREATE TABLE recipe_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL,
        document TEXT CHECK (document IS NULL OR json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX recipe_revisions_by_slug ON recipe_revisions (slug, id);
      CREATE TRIGGER recipe_revisions_no_update BEFORE UPDATE ON recipe_revisions
      BEGIN SELECT RAISE(ABORT, 'recipe_revisions is append-only'); END;
      CREATE TRIGGER recipe_revisions_no_delete BEFORE DELETE ON recipe_revisions
      BEGIN SELECT RAISE(ABORT, 'recipe_revisions is append-only'); END;
    `,
  },
  {
    version: 7,
    name: "sales log",
    sql: `
      -- Sales made away from the website (markets, private orders), entered
      -- in /admin/sales. Only totals: no customer details. They count toward
      -- the cottage food annual sales limit. sale_date is a Texas date.
      CREATE TABLE sales_entries (
        id TEXT PRIMARY KEY,
        sale_date TEXT NOT NULL CHECK (sale_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        market_id TEXT,
        place TEXT NOT NULL CHECK (length(place) BETWEEN 1 AND 120),
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX sales_entries_by_date ON sales_entries (sale_date);

      -- Append-only history of every sales entry change. document is null
      -- when the entry was removed.
      CREATE TABLE sales_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL,
        document TEXT CHECK (document IS NULL OR json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX sales_revisions_by_entry ON sales_revisions (entry_id, id);
      CREATE TRIGGER sales_revisions_no_update BEFORE UPDATE ON sales_revisions
      BEGIN SELECT RAISE(ABORT, 'sales_revisions is append-only'); END;
      CREATE TRIGGER sales_revisions_no_delete BEFORE DELETE ON sales_revisions
      BEGIN SELECT RAISE(ABORT, 'sales_revisions is append-only'); END;
    `,
  },
  {
    version: 8,
    name: "delivery and pickup",
    sql: `
      -- Delivery and pickup settings, edited in /admin/delivery. Each
      -- document is validated with the schemas in src/content/schema.ts
      -- (pending and verified values included). Saves go live directly.
      CREATE TABLE fulfillment_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;

      -- Public places where orders are handed over. Their addresses are shown.
      CREATE TABLE pickup_places (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('published', 'draft')),
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE pickup_dates (
        id TEXT PRIMARY KEY,
        place_id TEXT NOT NULL REFERENCES pickup_places (id),
        date TEXT NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX pickup_dates_by_place ON pickup_dates (place_id, date);

      -- Append-only history of every change. document is null when a place or
      -- date was deleted.
      CREATE TABLE fulfillment_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('settings', 'place', 'date')),
        record_id TEXT NOT NULL,
        place_id TEXT,
        document TEXT CHECK (document IS NULL OR json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX fulfillment_revisions_by_place ON fulfillment_revisions (place_id, id);
      CREATE TRIGGER fulfillment_revisions_no_update BEFORE UPDATE ON fulfillment_revisions
      BEGIN SELECT RAISE(ABORT, 'fulfillment_revisions is append-only'); END;
      CREATE TRIGGER fulfillment_revisions_no_delete BEFORE DELETE ON fulfillment_revisions
      BEGIN SELECT RAISE(ABORT, 'fulfillment_revisions is append-only'); END;
    `,
  },
  {
    version: 9,
    name: "delivery area outlines",
    sql: `
      -- ZIP code outlines (GeoJSON, from the Census Bureau's TIGERweb) for
      -- the delivery area map, fetched when the delivery ZIP codes are saved.
      -- A copy of public data: safe to clear, it is fetched again. geometry
      -- is null when the Census has no area for the ZIP code.
      CREATE TABLE delivery_zip_areas (
        zip TEXT PRIMARY KEY CHECK (length(zip) = 5),
        geometry TEXT CHECK (geometry IS NULL OR json_valid(geometry)),
        fetched_at TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 10,
    name: "orders",
    sql: `
      -- Orders taken by hand in /admin/orders (src/lib/db/order-store.ts).
      -- document holds the order (customer name, lines, amount, handover,
      -- payment, stage); the other columns are copies for listing and sales
      -- totals. sales_date is the Texas date it counts toward the yearly
      -- sales total (paid or handed over, whichever came first); null while
      -- it doesn't count, and for cancelled orders.
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        number INTEGER NOT NULL UNIQUE,
        stage TEXT NOT NULL,
        due_date TEXT NOT NULL,
        amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
        sales_date TEXT,
        closed_at TEXT,
        document TEXT NOT NULL CHECK (json_valid(document)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX orders_by_stage ON orders (stage, due_date);
      CREATE INDEX orders_by_sales_date ON orders (sales_date);

      -- Customer contact details, kept apart from the order and its history
      -- so they can be removed for good 90 days after the order is closed.
      CREATE TABLE order_contacts (
        order_id TEXT PRIMARY KEY REFERENCES orders (id) ON DELETE CASCADE,
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT ''
      ) STRICT;

      -- Append-only history of every order change (no contact details).
      CREATE TABLE order_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL,
        document TEXT NOT NULL CHECK (json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX order_revisions_by_order ON order_revisions (order_id, id);
      CREATE TRIGGER order_revisions_no_update BEFORE UPDATE ON order_revisions
      BEGIN SELECT RAISE(ABORT, 'order_revisions is append-only'); END;
      CREATE TRIGGER order_revisions_no_delete BEFORE DELETE ON order_revisions
      BEGIN SELECT RAISE(ABORT, 'order_revisions is append-only'); END;
    `,
  },
  {
    version: 11,
    name: "stock",
    sql: `
      -- Jars in and out (src/lib/db/stock-store.ts): batches made, market
      -- sales, jars given away or damaged, counts (stored as the difference
      -- from what was expected), and orders handed over (one entry per
      -- order, kept in step with the order, id 'order-<order id>').
      -- Jars on hand for a size = the sum of its stock_lines.
      CREATE TABLE stock_entries (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('batch', 'market', 'write-off', 'count', 'order')),
        entry_date TEXT NOT NULL,
        order_id TEXT REFERENCES orders (id) ON DELETE CASCADE,
        document TEXT NOT NULL CHECK (json_valid(document)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX stock_entries_by_date ON stock_entries (entry_date, created_at);

      CREATE TABLE stock_lines (
        entry_id TEXT NOT NULL REFERENCES stock_entries (id) ON DELETE CASCADE,
        sku TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        PRIMARY KEY (entry_id, sku)
      ) STRICT;
      CREATE INDEX stock_lines_by_sku ON stock_lines (sku);

      -- Append-only history of every entry recorded or removed by hand.
      -- document is null when the entry was removed. Order entries follow
      -- the order, whose own history is in order_revisions.
      CREATE TABLE stock_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL,
        document TEXT CHECK (document IS NULL OR json_valid(document)),
        changed_at TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        reason TEXT NOT NULL
      ) STRICT;
      CREATE INDEX stock_revisions_by_entry ON stock_revisions (entry_id, id);
      CREATE TRIGGER stock_revisions_no_update BEFORE UPDATE ON stock_revisions
      BEGIN SELECT RAISE(ABORT, 'stock_revisions is append-only'); END;
      CREATE TRIGGER stock_revisions_no_delete BEFORE DELETE ON stock_revisions
      BEGIN SELECT RAISE(ABORT, 'stock_revisions is append-only'); END;

      -- Orders already handed over take their jars, as they will from now on.
      INSERT INTO stock_entries (id, kind, entry_date, order_id, document, created_at, updated_at)
      SELECT 'order-' || o.id, 'order', json_extract(o.document, '$.handedOverOn'), o.id,
        json_object('id', 'order-' || o.id, 'kind', 'order', 'date', json_extract(o.document, '$.handedOverOn'),
          'lines', json((SELECT json_group_array(json_object('sku', json_extract(l.value, '$.sku'),
            'productSlug', json_extract(l.value, '$.productSlug'), 'name', json_extract(l.value, '$.name'),
            'quantity', -json_extract(l.value, '$.quantity'), 'counted', NULL))
            FROM json_each(o.document, '$.lines') l)),
          'note', '', 'recipeVersion', '', 'place', NULL, 'salesEntryId', NULL, 'orderId', o.id),
        o.updated_at, o.updated_at
      FROM orders o WHERE o.stage = 'done';
      INSERT INTO stock_lines (entry_id, sku, quantity)
      SELECT 'order-' || o.id, json_extract(l.value, '$.sku'), -SUM(json_extract(l.value, '$.quantity'))
      FROM orders o, json_each(o.document, '$.lines') l WHERE o.stage = 'done'
      GROUP BY o.id, json_extract(l.value, '$.sku');
    `,
  },
];

export const LATEST_SCHEMA_VERSION = migrations.at(-1)!.version;
