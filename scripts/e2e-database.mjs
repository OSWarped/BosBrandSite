// Runs the browser tests and the purchase rehearsal with products read from a
// SQLite database (PRODUCT_SOURCE=database) instead of the files. The
// database is created in a temporary folder and filled from
// src/content/products.ts, so every test should pass exactly as it does with
// the files. Extra arguments go to both Playwright runs.
//
//   npm run test:e2e:database
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "bos-e2e-db-"));
const env = { ...process.env, PRODUCT_SOURCE: "database", DATABASE_PATH: join(folder, "bosbrand.sqlite") };
const run = (args) => spawnSync("npm", args, { env, stdio: "inherit", shell: process.platform === "win32" }).status ?? 1;

let status = 0;
try {
  for (const args of [
    ["run", "-s", "db:migrate"],
    ["run", "-s", "db:import-products"],
    ["exec", "--", "playwright", "test", "--project=desktop", "--project=mobile", ...process.argv.slice(2)],
    ["exec", "--", "playwright", "test", "-c", "playwright.commerce.config.ts", ...process.argv.slice(2)],
  ]) {
    status = run(args);
    if (status !== 0) break;
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exit(status);
