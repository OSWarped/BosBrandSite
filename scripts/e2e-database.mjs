// Runs the browser tests and the purchase rehearsal with products read from a
// SQLite database (PRODUCT_SOURCE=database) instead of the files. The
// database is created in a temporary folder and filled from
// src/content/products.ts, so every test should pass exactly as it does with
// the files. Extra arguments go to both Playwright runs.
//
// It also switches the admin area on for localhost and creates an account
// with a random password, which e2e/admin.spec.ts signs in with, and points
// UPLOADS_PATH at the same temporary folder for photo uploads. Finally it
// runs the product editing test (e2e/admin-editing.spec.ts) on its own.
//
//   npm run test:e2e:database
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "bos-e2e-db-"));
const env = {
  ...process.env,
  PRODUCT_SOURCE: "database",
  DATABASE_PATH: join(folder, "bosbrand.sqlite"),
  UPLOADS_PATH: join(folder, "uploads"),
  FEATURE_ADMIN: "true",
  // Fixed answers instead of the Census map services (see src/lib/geo/census.ts).
  GEO_LOOKUP: "fake",
  ADMIN_ALLOWED_NETWORKS: "127.0.0.1/32,::1/128",
  E2E_ADMIN_USERNAME: "e2e-admin",
  E2E_ADMIN_PASSWORD: randomBytes(18).toString("base64url"),
};
const run = (args, input, extraEnv = {}) =>
  spawnSync("npm", args, {
    env: { ...env, ...extraEnv },
    input,
    stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
    shell: process.platform === "win32",
  }).status ?? 1;

let status = 0;
try {
  for (const args of [
    ["run", "-s", "db:migrate"],
    ["run", "-s", "db:import-products"],
    ["run", "-s", "db:admin", "--", "add", env.E2E_ADMIN_USERNAME, "--password-stdin"],
    ["exec", "--", "playwright", "test", "--project=desktop", "--project=mobile", ...process.argv.slice(2)],
    ["exec", "--", "playwright", "test", "-c", "playwright.commerce.config.ts", ...process.argv.slice(2)],
    // These change products, recipes, markets, delivery, orders and stock, so they run last, one file at a
    // time: saves in one file would otherwise refresh pages another file is checking.
    ["exec", "--", "playwright", "test", "--project=desktop", "--workers=1", "e2e/admin-editing.spec.ts", "e2e/admin-markets.spec.ts", "e2e/admin-recipes.spec.ts", "e2e/admin-sales.spec.ts", "e2e/admin-delivery.spec.ts", "e2e/admin-orders.spec.ts", "e2e/admin-stock.spec.ts", ...process.argv.slice(2)],
  ]) {
    status = run(
      args,
      args.includes("--password-stdin") ? `${env.E2E_ADMIN_PASSWORD}\n` : undefined,
      args.includes("e2e/admin-editing.spec.ts") ? { E2E_ADMIN_EDITING: "1" } : {},
    );
    if (status !== 0) break;
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exit(status);
