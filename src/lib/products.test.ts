// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { products as productFiles } from "@/content/products";
import { migrate, openDatabase } from "@/lib/db/database";
import { importProducts } from "@/lib/db/product-store";
import { readAllProducts } from "./products";

/** Which source the site is configured for, and the database it would open. */
const state = vi.hoisted(() => ({ source: "files", db: undefined as unknown }));
vi.mock("@/config/env", () => ({ getEnv: () => ({ PRODUCT_SOURCE: state.source, CONTENT_FIXTURES: undefined }) }));
vi.mock("@/lib/db/app-database", () => ({
  getAppDatabase: () => {
    if (!state.db) throw new Error("DATABASE_PATH is not set");
    return state.db;
  },
}));

describe("readAllProducts", () => {
  beforeEach(() => {
    state.source = "files";
    state.db = undefined;
  });

  it("gives identical products from the files and from an imported database", () => {
    const fromFiles = readAllProducts();
    const db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, productFiles, { changedBy: "test", reason: "parity" });

    state.source = "database";
    state.db = db;
    expect(readAllProducts()).toEqual(fromFiles);
  });

  it("never falls back to the files when the database is unavailable", () => {
    state.source = "database";
    expect(() => readAllProducts()).toThrow("DATABASE_PATH is not set");
  });

  it("reflects a database change on the next read (no stale copy)", () => {
    const db = openDatabase(":memory:", { create: true });
    migrate(db);
    importProducts(db, productFiles, { changedBy: "test", reason: "parity" });
    state.source = "database";
    state.db = db;
    expect(readAllProducts()).toHaveLength(productFiles.length);
    db.prepare("DELETE FROM products WHERE slug = 'cinnamon'").run();
    expect(readAllProducts().map((p) => p.slug)).not.toContain("cinnamon");
  });
});
