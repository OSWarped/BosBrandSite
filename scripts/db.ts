/**
 * Database command-line tool. Uses DATABASE_PATH (or --database <path>).
 *
 *   npm run db:migrate                     create the file if needed and apply pending migrations
 *                                          (applying migration 6 also copies src/content/recipes.ts in)
 *   npm run db:status                      schema version, product, market, recipe, sales log, order and stock counts
 *   npm run db:import-products [-- --replace [--force]]
 *                                          copy src/content/products.ts into the database, and
 *                                          src/content/markets.ts and recipes.ts too, each only while
 *                                          the database has none
 *   npm run db:export-products [-- --out products.json]
 *                                          write the database's products as JSON (stdout by default)
 *
 * Admin accounts (see docs/admin.md). Passwords are typed at a hidden prompt,
 * or piped in with --password-stdin; never pass one as an argument.
 *   npm run db:admin -- list
 *   npm run db:admin -- add <username>
 *   npm run db:admin -- password <username>  new password; signs them out everywhere
 *   npm run db:admin -- disable <username>   blocks sign-in and signs them out
 *   npm run db:admin -- enable <username>
 *
 * Photos (needs UPLOADS_PATH, or --uploads <path>):
 *   npm run db:media-unused [-- --delete]   list (or delete) uploaded photos no product,
 *                                          draft or past version uses; skips the last hour's
 *
 * See docs/database.md.
 */
import { statSync, unlinkSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { createInterface } from "node:readline";
import { marketEvents, markets } from "../src/content/markets";
import { products } from "../src/content/products";
import { fulfillment, pickupDates, pickupPlaces } from "../src/content/fulfillment";
import { recipes } from "../src/content/recipes";
import { openDatabase, migrate, schemaVersion, assertMigrated } from "../src/lib/db/database";
import { importMarkets } from "../src/lib/db/market-store";
import { importFulfillment } from "../src/lib/db/fulfillment-store";
import { importRecipes } from "../src/lib/db/recipe-store";
import { LATEST_SCHEMA_VERSION } from "../src/lib/db/migrations";
import { importProducts, readProducts } from "../src/lib/db/product-store";
import { passwordProblem } from "../src/lib/admin/password";
import { createUser, listUsers, setDisabled, setPassword } from "../src/lib/admin/store";
import { mediaFile, unusedMedia } from "../src/lib/media/media";

const args = process.argv.slice(2);
/** Arguments that aren't options: the command, then (for admin) the action and username. */
const positional = args.filter((a, i) => !a.startsWith("--") && !["--database", "--out", "--uploads"].includes(args[i - 1]));
const command = positional[0];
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

if (!command || !["migrate", "status", "import-products", "export-products", "admin", "media-unused"].includes(command)) {
  fail(
    "Usage: tsx scripts/db.ts <migrate|status|import-products|export-products> [--database path] [--replace] [--out file]\n" +
      "       tsx scripts/db.ts admin <list|add|password|disable|enable> [username] [--password-stdin]\n" +
      "       tsx scripts/db.ts media-unused [--uploads path] [--delete]",
  );
}

/** Reads one line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("No terminal to prompt on: use --password-stdin."));
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const output = rl as unknown as { _writeToOutput: (s: string) => void };
    let asked = false;
    output._writeToOutput = (s: string) => {
      if (!asked) {
        process.stdout.write(s);
        asked = true;
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function readStdin(): Promise<string> {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.replace(/\r?\n$/, "");
}

/** A new password: piped in, or typed twice at a hidden prompt. */
async function newPassword(): Promise<string> {
  let password: string;
  if (flag("--password-stdin")) {
    password = await readStdin();
  } else {
    password = await promptHidden("New password: ");
    if ((await promptHidden("Same password again: ")) !== password) fail("The passwords don’t match.");
  }
  const problem = passwordProblem(password);
  if (problem) fail(problem);
  return password;
}

if (!path) fail("Set DATABASE_PATH (or pass --database <path>).");

let db: ReturnType<typeof openDatabase>;
try {
  db = openDatabase(path!, { create: command === "migrate" });
} catch (error) {
  fail(`Can't open ${path}: ${error instanceof Error ? error.message : error}. Run npm run db:migrate to create it.`);
}

/** Copies delivery and pickup from src/content/fulfillment.ts once; then they're edited in /admin/delivery. */
function copyFulfillment(why: string) {
  const result = importFulfillment(
    db,
    { settings: fulfillment, places: pickupPlaces, dates: pickupDates },
    { changedBy: `cli:${userInfo().username}`, reason: `Imported from src/content/fulfillment.ts (${why})`, at: new Date().toISOString() },
  );
  console.log(
    result.imported
      ? `Delivery and pickup: copied the settings, ${result.places} pickup place(s) and ${result.dates} pickup date(s) from src/content/fulfillment.ts.`
      : "Delivery and pickup: the database already has settings, so src/content/fulfillment.ts was not imported.",
  );
}

async function run(db: ReturnType<typeof openDatabase>): Promise<void> {
  if (command === "migrate") {
    const applied = migrate(db);
    console.log(
      applied.length
        ? `Applied ${applied.map((m) => `${m.version} (${m.name})`).join(", ")}. Schema is at version ${schemaVersion(db)}.`
        : `Already up to date at version ${schemaVersion(db)}.`,
    );
    // Migration 6 moves recipes into the database: copy the current ones in as
    // it's applied, so a site already reading the database keeps its recipes.
    if (applied.some((m) => m.version === 6)) {
      const result = importRecipes(db, recipes, {
        changedBy: `cli:${userInfo().username}`,
        reason: "Imported from src/content/recipes.ts (migration 6)",
        at: new Date().toISOString(),
      });
      if (result.imported) console.log(`Copied ${result.recipes} recipe(s) from src/content/recipes.ts into the database.`);
    }
    // Migration 8 moves delivery and pickup into the database: copy the settings in as it's applied.
    if (applied.some((m) => m.version === 8)) copyFulfillment("migration 8");
  } else if (command === "status") {
    const version = schemaVersion(db);
    console.log(`Schema version ${version} (this code expects ${LATEST_SCHEMA_VERSION}).`);
    if (version >= 1) {
      const { count } = db.prepare("SELECT COUNT(*) AS count FROM products").get() as { count: number };
      console.log(`${count} product${count === 1 ? "" : "s"}.`);
    }
    if (version >= 5) {
      const markets = db.prepare("SELECT COUNT(*) FROM markets").pluck().get() as number;
      const dates = db.prepare("SELECT COUNT(*) FROM market_events").pluck().get() as number;
      console.log(`${markets} market${markets === 1 ? "" : "s"}, ${dates} market date${dates === 1 ? "" : "s"}.`);
    }
    if (version >= 6) {
      const recipes = db.prepare("SELECT COUNT(*) FROM recipes").pluck().get() as number;
      console.log(`${recipes} recipe${recipes === 1 ? "" : "s"}.`);
    }
    if (version >= 8) {
      const places = db.prepare("SELECT COUNT(*) FROM pickup_places").pluck().get() as number;
      const dates = db.prepare("SELECT COUNT(*) FROM pickup_dates").pluck().get() as number;
      console.log(`${places} pickup place${places === 1 ? "" : "s"}, ${dates} pickup date${dates === 1 ? "" : "s"}.`);
    }
    if (version >= 9) {
      const areas = db.prepare("SELECT COUNT(*) FROM delivery_zip_areas").pluck().get() as number;
      console.log(`${areas} delivery ZIP outline${areas === 1 ? "" : "s"} stored for the map.`);
    }
    if (version >= 7) {
      const sales = db.prepare("SELECT COUNT(*) FROM sales_entries").pluck().get() as number;
      console.log(`${sales} sales log entr${sales === 1 ? "y" : "ies"}.`);
      if (version >= 10) {
        const orders = db.prepare("SELECT COUNT(*) FROM orders").pluck().get() as number;
        const open = db.prepare("SELECT COUNT(*) FROM orders WHERE stage NOT IN ('done', 'cancelled')").pluck().get() as number;
        console.log(`${orders} order${orders === 1 ? "" : "s"} (${open} open).`);
      }
      if (version >= 11) {
        const entries = db.prepare("SELECT COUNT(*) FROM stock_entries WHERE kind <> 'order'").pluck().get() as number;
        console.log(`${entries} stock entr${entries === 1 ? "y" : "ies"} recorded by hand.`);
      }
    }
  } else if (command === "import-products") {
    assertMigrated(db);
    const result = importProducts(db, products, {
      replace: flag("--replace"),
      force: flag("--force"),
      changedBy: `cli:${userInfo().username}`,
      reason: "Imported from src/content/products.ts",
    });
    console.log(`Inserted: ${result.inserted.join(", ") || "none"}`);
    console.log(`Updated: ${result.updated.join(", ") || "none"}`);
    console.log(`Unchanged: ${result.unchanged.join(", ") || "none"}`);
    if (result.onlyInDatabase.length) {
      console.log(`Only in the database (left as they are): ${result.onlyInDatabase.join(", ")}`);
    }
    // Markets are copied once: after that the database (edited in /admin) is the master copy.
    const marketResult = importMarkets(db, markets, marketEvents, {
      changedBy: `cli:${userInfo().username}`,
      reason: "Imported from src/content/markets.ts",
      at: new Date().toISOString(),
    });
    console.log(
      marketResult.imported
        ? `Markets: imported ${marketResult.markets} market(s) and ${marketResult.events} date(s).`
        : "Markets: the database already has markets, so src/content/markets.ts was not imported.",
    );
    // Recipes too: copied once, then edited in /admin/recipes.
    const recipeResult = importRecipes(db, recipes, {
      changedBy: `cli:${userInfo().username}`,
      reason: "Imported from src/content/recipes.ts",
      at: new Date().toISOString(),
    });
    console.log(
      recipeResult.imported
        ? `Recipes: imported ${recipeResult.recipes} recipe(s).`
        : "Recipes: the database already has recipes, so src/content/recipes.ts was not imported.",
    );
    copyFulfillment("import");
  } else if (command === "admin") {
    assertMigrated(db);
    const [, action, username] = positional;
    const needsName = ["add", "password", "disable", "enable"];
    if (!action || ![...needsName, "list"].includes(action)) fail("Usage: npm run db:admin -- <list|add|password|disable|enable> [username]");
    if (needsName.includes(action) && !username) fail(`Usage: npm run db:admin -- ${action} <username>`);
    if (action === "list") {
      const users = listUsers(db);
      if (!users.length) console.log("No admin accounts yet. Add one with: npm run db:admin -- add <username>");
      for (const u of users) console.log(`${u.username}${u.disabled ? " (disabled)" : ""}, added ${u.createdAt}`);
    } else if (action === "add") {
      await createUser(db, username, await newPassword());
      console.log(`Added ${username}.`);
    } else if (action === "password") {
      await setPassword(db, username, await newPassword());
      console.log(`Changed the password for ${username} and signed them out everywhere.`);
    } else {
      setDisabled(db, username, action === "disable");
      console.log(action === "disable" ? `Disabled ${username} and signed them out.` : `Enabled ${username}.`);
    }
  } else if (command === "media-unused") {
    assertMigrated(db);
    const uploads = option("--uploads") ?? process.env.UPLOADS_PATH;
    if (!uploads) fail("Set UPLOADS_PATH (or pass --uploads <path>).");
    // A photo uploaded in the last hour may belong to an edit that's still being saved.
    const cutoff = Date.now() - 60 * 60 * 1000;
    const unused = (await unusedMedia(db, uploads)).filter((name) => statSync(mediaFile(uploads, name)!.path).mtimeMs < cutoff);
    if (!unused.length) console.log("No unused photos.");
    for (const name of unused) {
      if (flag("--delete")) unlinkSync(mediaFile(uploads, name)!.path);
      console.log(`${flag("--delete") ? "Deleted" : "Unused"}: ${name}`);
    }
    if (unused.length && !flag("--delete")) console.log("Nothing deleted. Run again with -- --delete to remove them (back up first).");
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
}

run(db).then(
  () => db.close(),
  (error) => {
    db.close();
    fail(error instanceof Error ? error.message : String(error));
  },
);
