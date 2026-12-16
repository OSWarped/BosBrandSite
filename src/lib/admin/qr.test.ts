import jsQR from "jsqr";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { products as productFiles } from "@/content/products";
import { type DB, migrate, openDatabase } from "../db/database";
import { importProducts, readProduct } from "../db/product-store";
import { createProduct, deleteProduct } from "./product-create";
import { getDraft, publishDraft, publishProblems, restoreAsDraft, saveDraft } from "./product-editor";
import { notPrintableReason, qrCodeProblem, qrLink, qrPng, qrSvg, setQrCode } from "./qr";

const by = { username: "bo", now: new Date("2026-12-16T12:00:00Z") };
const context = { ingredientIds: ["almonds", "cashews", "macadamias", "coconut"], recipeSlugs: [] };
const newProduct = (db: DB, name: string) =>
  createProduct(db, { name, slug: "", category: "Mixed Nut Butter", sku: "", sizeLabel: "4 oz (113 g)", netWeightGrams: "113", copyFrom: "" }, by);
const publish = (db: DB, slug: string) => publishDraft(db, slug, { ...by, context });

/** Reads a QR code back from an image, the way a phone camera would. */
async function scan(image: Buffer): Promise<string | null> {
  const { data, info } = await sharp(image).flatten({ background: "#ffffff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

let db: DB;
beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
  importProducts(db, productFiles, { changedBy: "test", reason: "seed" });
});

describe("QR code rules", () => {
  it("checks the format and refuses codes another product has", () => {
    const slug = newProduct(db, "Honey Cinnamon");
    expect(qrCodeProblem(db, slug, "")).toMatch(/Enter a code/);
    expect(qrCodeProblem(db, slug, "Honey Cinnamon")).toMatch(/lowercase/);
    expect(qrCodeProblem(db, slug, "honey--cinnamon")).toMatch(/lowercase/);
    expect(qrCodeProblem(db, slug, "a".repeat(41))).toMatch(/40 characters/);
    expect(qrCodeProblem(db, slug, "original")).toBe("Another product already has this QR code.");
    expect(qrCodeProblem(db, slug, "honey-cinnamon")).toBeNull();
    // The Original's own code is fine for The Original.
    expect(qrCodeProblem(db, "the-original", "original")).toBeNull();
  });

  it("puts a first code in the draft; it goes live with the next publish", () => {
    const slug = newProduct(db, "Honey Cinnamon");
    expect(setQrCode(db, slug, " Honey-Cinnamon ", by)).toEqual({ ok: true });
    expect(getDraft(db, slug)?.product.qrCode).toBe("honey-cinnamon");
    expect(readProduct(db, slug)?.qrCode).toBeUndefined();
    // Until it's live it can still be changed.
    expect(setQrCode(db, slug, "honey", by)).toEqual({ ok: true });
    expect(publish(db, slug)).toEqual({ ok: true });
    expect(readProduct(db, slug)?.qrCode).toBe("honey");
    expect(db.prepare("SELECT slug FROM product_qr_codes WHERE code = 'honey'").pluck().get()).toBe(slug);
  });

  it("never changes or removes a live code", () => {
    expect(setQrCode(db, "the-original", "orig", by)).toEqual({
      ok: false,
      error: "This product’s QR code is original, and it can’t be changed.",
    });
    const live = readProduct(db, "the-original")!;
    expect(publishProblems({ ...live, qrCode: "orig" }, live, [], context)).toContain(
      "The QR code can’t be changed: jars in circulation point to it.",
    );
    expect(publishProblems({ ...live, qrCode: undefined }, live, [], context)).toContain(
      "The QR code can’t be changed: jars in circulation point to it.",
    );
  });

  it("restoring a version from before the code was set can't remove it", () => {
    const slug = newProduct(db, "Honey Cinnamon");
    const first = db.prepare("SELECT MAX(id) FROM product_revisions WHERE slug = ?").pluck().get(slug) as number;
    setQrCode(db, slug, "honey", by);
    publish(db, slug);
    restoreAsDraft(db, slug, first, by);
    const result = publish(db, slug);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems).toContain("The QR code can’t be changed: jars in circulation point to it.");
  });

  it("never gives out a code again, even after its product is deleted", () => {
    const first = newProduct(db, "Honey Cinnamon");
    setQrCode(db, first, "honey", by);
    publish(db, first); // live code, product still hidden: it can still be deleted
    deleteProduct(db, first, by);
    const second = newProduct(db, "Honey Vanilla");
    expect(qrCodeProblem(db, second, "honey")).toMatch(/used by another product before/);
    expect(setQrCode(db, second, "honey", by).ok).toBe(false);
    // Publishing re-checks, in case the code was put in the draft another way.
    saveDraft(db, { ...readProduct(db, second)!, qrCode: "honey" }, by);
    const result = publish(db, second);
    expect(!result.ok && result.problems).toContain("The QR code honey was used by another product before. Choose another.");
  });

  it("a draft can't take a code another product went live with meanwhile", () => {
    const a = newProduct(db, "Honey Cinnamon");
    const b = newProduct(db, "Honey Vanilla");
    setQrCode(db, a, "honey", by);
    setQrCode(db, b, "honey", by);
    expect(publish(db, a)).toEqual({ ok: true });
    const result = publish(db, b);
    expect(!result.ok && result.problems).toContain("The QR code honey already belongs to Honey Cinnamon.");
  });
});

describe("QR images", () => {
  it("only offers printing for a real https domain", () => {
    expect(notPrintableReason(new URL("http://192.168.20.68:3010"))).toMatch(/only works on the home network/);
    expect(notPrintableReason(new URL("http://localhost:3000"))).toMatch(/home network/);
    expect(notPrintableReason(new URL("https://blake-web.local"))).toMatch(/home network/);
    expect(notPrintableReason(new URL("https://intranet"))).toMatch(/home network/);
    expect(notPrintableReason(new URL("http://bosbrand.example"))).toMatch(/isn’t secure/);
    expect(notPrintableReason(new URL("https://bosbrand.example"))).toBeNull();
  });

  it("builds the permanent link", () => {
    expect(qrLink(new URL("https://bosbrand.example"), "original")).toBe("https://bosbrand.example/p/original");
    expect(qrLink(new URL("https://bosbrand.example/"), "honey")).toBe("https://bosbrand.example/p/honey");
  });

  it("PNG and SVG both scan back to exactly the link", async () => {
    const link = "https://bosbrand.example/p/honey-cinnamon";
    const png = await qrPng(link, 600);
    expect((await sharp(png).metadata()).width).toBe(600);
    expect(await scan(png)).toBe(link);
    const svg = await qrSvg(link);
    expect(svg).toMatch(/^<svg/);
    expect(await scan(await sharp(Buffer.from(svg), { density: 300 }).png().toBuffer())).toBe(link);
  });
});
