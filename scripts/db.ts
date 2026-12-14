/**
 * Database command-line tool. Uses DATABASE_PATH (or --database <path>).
 *
 *   npm run db:migrate                     create the file if needed and apply pending migrations
 *   npm run db:status                      schema version and product count
 *   npm run db:import-products [-- --replace]
 *                                          copy src/content/products.ts into the database
 *   npm run db:export-products [-- --out products.json]
 *                                          write the database's products as JSON (stdout by default)
 *
 * See docs/database.md.
 */
import { writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { products } from "../src/content/products";
import { openDatabase, migrate, schemaVersion, assertMigrated } from "../src/lib/db/database";
import { LATEST_SCHEMA_VERSION } from "../src/lib/db/migrations";
import { ImportConflictError, importProducts, readProducts } from "../src/lib/db/product-store";

const args = process.argv.slice(2);
const command = args[0];
const option = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const flag = (name: string) => args.includes(name);

const path = option("--database") ?? process.env.DATABASE_PATH;
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!command || !["migrate", "status", "import-products", "export-products"].includes(command)) {
  fail("Usage: tsx scripts/db.ts <migrate|status|import-products|export-products> [--database path] [--replace] [--out file]");
}
if (!path) fail("Set DATABASE_PATH (or pass --database <path>).");

let db: ReturnType<typeof openDatabase>;
try {
  db = openDatabase(path!, { create: command === "migrate" });
} catch (error) {
  fail(`Can't open ${path}: ${error instanceof Error ? error.message : error}. Run npm run db:migrate to create it.`);
}
try {
  if (command === "migrate") {
    const applied = migrate(db);
    console.log(
      applied.length
        ? `Applied ${applied.map((m) => `${m.version} (${m.name})`).join(", ")}. Schema is at version ${schemaVersion(db)}.`
        : `Already up to date at version ${schemaVersion(db)}.`,
    );
  } else if (command === "status") {
    const version = schemaVersion(db);
    console.log(`Schema version ${version} (this code expects ${LATEST_SCHEMA_VERSION}).`);
    if (version >= 1) {
      const { count } = db.prepare("SELECT COUNT(*) AS count FROM products").get() as { count: number };
      console.log(`${count} product${count === 1 ? "" : "s"}.`);
    }
  } else if (command === "import-products") {
    assertMigrated(db);
    const result = importProducts(db, products, {
      replace: flag("--replace"),
      changedBy: `cli:${userInfo().username}`,
      reason: "Imported from src/content/products.ts",
    });
    console.log(`Inserted: ${result.inserted.join(", ") || "none"}`);
    console.log(`Updated: ${result.updated.join(", ") || "none"}`);
    console.log(`Unchanged: ${result.unchanged.join(", ") || "none"}`);
    if (result.onlyInDatabase.length) {
      console.log(`Only in the database (left as they are): ${result.onlyInDatabase.join(", ")}`);
    }
  } else if (command === "export-products") {
    assertMigrated(db);
    const json = `${JSON.stringify(readProducts(db), null, 2)}\n`;
    const out = option("--out");
    if (out) {
      writeFileSync(out, json, { flag: "wx" });
      console.error(`Wrote ${out}.`);
    } else {
      process.stdout.write(json);
    }
  }
} catch (error) {
  fail(error instanceof ImportConflictError || error instanceof Error ? error.message : String(error));
} finally {
  db.close();
}
