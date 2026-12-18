// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { verified } from "@/content/helpers";
import { products as productFiles } from "@/content/products";
import { product as productSchema } from "@/content/schema";
import { type DB, assertMigrated, migrate, openDatabase, schemaVersion } from "./database";
import { LATEST_SCHEMA_VERSION } from "./migrations";
import { ImportConflictError, importProducts, listRevisions, readProducts } from "./product-store";

const fromFiles = z.array(productSchema).parse(productFiles);
const by = { changedBy: "test", reason: "test import", now: new Date("2026-12-14T12:00:00Z") };

function freshDatabase(): DB {
  const db = openDatabase(":memory:", { create: true });
  migrate(db);
  return db;
}

describe("migrations", () => {
  it("bring an empty database to the latest version, and are safe to repeat", () => {
    const db = openDatabase(":memory:", { create: true });
    expect(schemaVersion(db)).toBe(0);
    expect(() => assertMigrated(db)).toThrow(/run npm run db:migrate/i);
    expect(migrate(db).map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(schemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(migrate(db)).toEqual([]);
    expect(() => assertMigrated(db)).not.toThrow();
  });
});

describe("product store", () => {
  let db: DB;
  beforeEach(() => {
    db = freshDatabase();
  });

  it("returns exactly the products in src/content/products.ts after an import (parity)", () => {
    const result = importProducts(db, productFiles, by);
    expect(result.inserted).toEqual(fromFiles.map((p) => p.slug));
    expect(readProducts(db)).toEqual(fromFiles);
  });

  it("is safe to import again: identical products are left alone", () => {
    importProducts(db, productFiles, by);
    const again = importProducts(db, productFiles, by);
    expect(again).toEqual({ inserted: [], updated: [], unchanged: fromFiles.map((p) => p.slug), onlyInDatabase: [] });
    expect(listRevisions(db, "the-original")).toHaveLength(1);
  });

  it("refuses to overwrite a changed product unless told to, and records each change", () => {
    importProducts(db, productFiles, by);
    const edited = fromFiles.map((p) => (p.slug === "the-original" ? { ...p, shortDescription: "Edited (test)." } : p));

    expect(() => importProducts(db, edited, by)).toThrow(ImportConflictError);
    expect(readProducts(db)[0].shortDescription).toBe(fromFiles[0].shortDescription);

    expect(importProducts(db, edited, { ...by, replace: true }).updated).toEqual(["the-original"]);
    expect(readProducts(db)[0].shortDescription).toBe("Edited (test).");
    expect(listRevisions(db, "the-original").map((r) => r.reason)).toEqual(["test import", "test import"]);
  });

  it("keeps products that are only in the database, and reports them", () => {
    importProducts(db, productFiles, by);
    const result = importProducts(db, fromFiles.filter((p) => p.slug !== "cinnamon"), by);
    expect(result.onlyInDatabase).toEqual(["cinnamon"]);
    expect(readProducts(db).map((p) => p.slug)).toContain("cinnamon");
  });

  it("validates imports with the product schema and rejects duplicate SKUs", () => {
    expect(() => importProducts(db, [{ ...fromFiles[0], slug: "" }], by)).toThrow();
    const twin = { ...fromFiles[0], slug: "twin", qrCode: undefined };
    expect(() => importProducts(db, [fromFiles[0], twin], by)).toThrow(/Duplicate sku/);
    expect(readProducts(db)).toEqual([]);
  });

  it("enforces unique SKUs and QR codes in the database itself", () => {
    importProducts(db, productFiles, by);
    const sku = fromFiles[0].variants[0].sku;
    expect(() => db.prepare("INSERT INTO product_skus (sku, slug) VALUES (?, ?)").run(sku, "chocolate")).toThrow(/UNIQUE/);
    expect(() => db.prepare("INSERT INTO product_qr_codes (code, slug) VALUES (?, ?)").run("original", "chocolate")).toThrow(/UNIQUE/);
  });

  it("keeps revision history append-only", () => {
    importProducts(db, productFiles, by);
    expect(() => db.prepare("UPDATE product_revisions SET reason = 'rewritten'").run()).toThrow(/append-only/);
    expect(() => db.prepare("DELETE FROM product_revisions").run()).toThrow(/append-only/);
  });

  it("refuses to serve a stored product that fails validation", () => {
    importProducts(db, productFiles, by);
    const broken = { ...fromFiles[0], variants: [{ ...fromFiles[0].variants[0], price: { status: "verified" } }] };
    db.prepare("UPDATE products SET document = ? WHERE slug = 'the-original'").run(JSON.stringify(broken));
    expect(() => readProducts(db)).toThrow(/"the-original" in the database is invalid/);
  });

  it("refuses a row whose columns disagree with its document", () => {
    importProducts(db, productFiles, by);
    db.prepare("UPDATE products SET status = 'published' WHERE slug = 'chocolate'").run();
    expect(() => readProducts(db)).toThrow(/doesn’t match|doesn't match/);
  });

  it("round-trips: an export imported into a new database is identical", () => {
    importProducts(db, productFiles, by);
    const copy = freshDatabase();
    importProducts(copy, readProducts(db), by);
    expect(readProducts(copy)).toEqual(readProducts(db));
  });

  it("keeps label approvals and pending values exactly as stored", () => {
    const approved = fromFiles.map((p) =>
      p.slug === "the-original" ? { ...p, storage: verified("Test storage text."), review: { label: true, safety: false } } : p,
    );
    importProducts(db, approved, by);
    const original = readProducts(db)[0];
    expect(original.storage).toEqual({ status: "verified", value: "Test storage text." });
    expect(original.review).toEqual({ label: true, safety: false });
    expect(original.variants[0].price.status).toBe("pending");
  });
});
