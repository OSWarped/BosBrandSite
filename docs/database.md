# Database

Products can be read from a SQLite database instead of `src/content/products.ts`, and edited in the [admin area](admin.md#editing-products). Markets, market dates and recipes live there too.

**Which copy is the master?** The database was first filled from `src/content/products.ts`. From the first time a product is published in the admin area, **the database is its master copy** and the file is only its starting point. `npm run db:import-products -- --replace` refuses to overwrite a product edited in the admin area unless you also add `--force`. For a readable snapshot of the database's products, run `npm run db:export-products -- --out products.json`.

## How it works

- **One SQLite file** at `DATABASE_PATH`. On `blake-web` that's `/srv/bosbrand/data/bosbrand.sqlite`, outside every release folder.
- **`PRODUCT_SOURCE`** chooses where the site reads products from:
  - `files` (the default) reads `src/content/products.ts`;
  - `database` reads the database.

  Markets, market dates and recipes follow the same setting.
- **Validated both ways:** products are checked with the same rules (`src/content/schema.ts`) whichever source is used, and in the database they're checked on the way in and on the way out. Pending values, verified values and the label and safety sign-offs mean exactly what they mean in the files.
- **No silent fallback:** with `PRODUCT_SOURCE=database`, a missing, unmigrated or invalid database makes product pages fail, and `/api/health` answers 503 (the reason goes to the service log). A deployment in that state is rolled back automatically.
- **Speed:** pages are cached, and refresh within minutes of a database change. QR-code links and real 404s for unknown products check the source on every request.
- **Who writes:** the public site opens the database read-only (`query_only`). Only the admin area (on its own connection) and the `npm run db:*` commands write to it.

| Table | Holds |
| --- | --- |
| `products` | One row per product: its slug, status, display order and the whole product document. |
| `product_skus`, `product_qr_codes` | One row per SKU and per QR code, so the database itself refuses duplicates across products. |
| `product_revisions` | Every version each product has had: when, by whom and why. The database refuses to change or delete these rows. |
| `product_drafts` | Unpublished edits from the admin area, at most one per product, with the revision each started from and the sign-offs given, withdrawn or cleared on it. |
| `markets`, `market_events` | Farmers markets and their dates, edited in the admin area (migration 5). The database refuses to delete a market that has dates. |
| `recipes`, `recipe_revisions` | Recipes, edited in the admin area, and every change to them (migration 6). Applying migration 6 copied `src/content/recipes.ts` in. The database refuses to change or delete history rows. |
| `fulfillment_settings`, `pickup_places`, `pickup_dates`, `fulfillment_revisions` | Delivery and pickup, edited in the admin area, and every change to them (migration 8). Applying migration 8 copied `src/content/fulfillment.ts` in. The database refuses to change or delete history rows. |
| `delivery_zip_areas` | ZIP code outlines for the delivery maps, fetched from the Census Bureau when the delivery ZIP codes are saved (migration 9). A copy of public data: safe to empty, it is fetched again on the next save. |
| `sales_entries`, `sales_revisions` | The sales log: sales away from the website, as totals, entered in the admin area, and every change to them (migration 7). Checkout counts them toward the annual sales limit. The database refuses to change or delete history rows. |
| `orders`, `order_contacts`, `order_revisions` | The order board (migration 10): each order as a document with copies of its stage, day, amount and sales date for listing and totals; customer contact details apart, removed 90 days after the order is closed; and every change (without contact details). Checkout counts paid or handed-over orders toward the annual sales limit. The database refuses to change or delete history rows. |
| `stock_entries`, `stock_lines`, `stock_revisions` | Stock (migration 11): jars in and out per size (batches, sales without an order, jars given away or damaged, counts stored as the difference, and one entry per handed-over order kept in step with the order); jars on hand are the sum of the lines. History of entries made by hand. Migration 11 gives orders already handed over their entry. The database refuses to change or delete history rows. |
| `market_revisions` | Every change to a market or date: when, by whom and why (a deleted record is stored as an empty version). The database refuses to change or delete these rows. |
| `admin_users`, `admin_sessions`, `admin_login_attempts` | Admin accounts, sign-ins and attempts: see [Admin area](admin.md). |
| `schema_migrations` | Which migrations have been applied. |

Code: [`src/lib/db/`](../src/lib/db/) (migrations, opening the database, the product store), [`src/lib/products.ts`](../src/lib/products.ts) (the one place the site reads products), [`scripts/db.ts`](../scripts/db.ts) (the commands).

## Commands

All of them use `DATABASE_PATH`, or `--database <path>`.

| Command | Does |
| --- | --- |
| `npm run db:migrate` | Creates the file if needed and applies pending migrations. Safe to repeat. Applying migration 6 also copies the recipes from `src/content/recipes.ts` in, so a site already reading the database keeps them; migration 8 does the same for the delivery and pickup settings. The deploy script runs it whenever `DATABASE_PATH` is set. |
| `npm run db:status` | Shows the schema version and the number of products, markets, market dates and recipes. |
| `npm run db:import-products` | Copies `src/content/products.ts` into the database. Products that are already identical are left alone. If a product differs, nothing is imported unless you add `-- --replace`. Products edited in the admin area are never replaced unless you add `--force` as well. Products that exist only in the database are reported and left alone. Every insert or change adds a revision. It also copies `src/content/markets.ts` and `src/content/recipes.ts` in, each only while the database has none. |
| `npm run db:admin -- <list\|add\|password\|disable\|enable> [username]` | Admin accounts: see [Admin area](admin.md#accounts). |
| `npm run db:media-unused [-- --delete]` | Lists uploaded photos that no product, draft or past version uses, and deletes them with `--delete`. Needs `UPLOADS_PATH` (or `--uploads <path>`). Photos uploaded in the last hour are skipped. See [Photos](admin.md#photos). |
| `npm run db:export-products` | Prints the database's products as JSON. `-- --out products.json` writes them to a new file instead. |

## Switching blake-web to the database

The live site keeps reading the files until you choose to switch. Each step that uses `sudo` runs in your own terminal.

1. **Deploy this version** (`sudo deploy/systemd/deploy-release.sh --apply`). If `/etc/bosbrand/environment` has `DATABASE_PATH=/srv/bosbrand/data/bosbrand.sqlite`, the deploy creates and migrates the database. Installs made before this version don't have that line: add it with `sudoedit /etc/bosbrand/environment` first.
2. **Create the database if needed and import the products** as the service account (its folders aren't readable by your own account, so the command changes folder as `bosbrand`). Migrating first is safe to repeat, and covers a `DATABASE_PATH` line added after the last deploy. Check the line is really saved with `sudo grep -n DATABASE_PATH /etc/bosbrand/environment`.
   ```bash
   sudo -u bosbrand bash -c 'cd /srv/bosbrand/app && export PATH=/opt/bosbrand/node/bin:$PATH DATABASE_PATH=/srv/bosbrand/data/bosbrand.sqlite && npm run db:migrate && npm run db:import-products && npm run db:status'
   ```
3. **Switch:** set `PRODUCT_SOURCE=database` in `/etc/bosbrand/environment` (`sudoedit`), then restart the service so it rereads its settings:
   ```bash
   sudo systemctl restart bos-brand-site.service
   ```
   QR links, 404s and `/api/health` use the database straight away. Pages prerendered at the last deploy refresh from the database within minutes, and every later deploy builds from it. (Redeploying the same commit is refused, so a restart is the way to apply a settings change.)
4. **Check** `/api/health`, the products page, The Original, a recipe, the sitemap and the QR link `/p/original`.

**Switching back** is one line: set `PRODUCT_SOURCE=files` and restart the service. The database stays as it is.

**Backups:** once products are edited in the admin area, the database is the only copy of those edits. Nightly backups go to `/var/backups/bosbrand` on the server's own disk, which doesn't protect against that disk failing. Until the external drive is attached, copy a backup (or a `db:export-products` snapshot) off the server after important edits. See [Deployment](deployment.md#backup-and-restore).

## Changing the database structure

Add a migration at the end of [`src/lib/db/migrations.ts`](../src/lib/db/migrations.ts) with the next version number.
- Never edit or reorder a migration once it has run anywhere.
- Only add tables, columns and indexes. The deploy migrates before the new release goes live, and a rollback runs older code against the newer database, so nothing older code reads may disappear.
- Add tests in [`src/lib/db/db.test.ts`](../src/lib/db/db.test.ts).

## Tests

- **Unit tests** (`npm run check`) cover:
  - migrations;
  - import, re-import, conflicts and `--replace`;
  - duplicate SKUs and QR codes;
  - append-only history and refusing invalid rows;
  - an export-and-import round trip;
  - exact parity between the database and the files;
  - the health check.
- **`npm run test:e2e:database`** creates a temporary database, imports the products, then runs the browser tests and the purchase rehearsal with `PRODUCT_SOURCE=database`. They should pass exactly as they do with the files.
