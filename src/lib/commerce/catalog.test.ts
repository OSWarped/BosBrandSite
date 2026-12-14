import { describe, expect, it } from "vitest";
import { verified } from "@/content/helpers";
import type { Product } from "@/content/schema";
import { getCatalog, getProduct } from "@/lib/content";
import { MAX_LINES, MAX_QUANTITY, buildCatalog, missingForOnlineSale, priceBag, sanitizeBag } from "./catalog";

const original = (await getProduct("the-original"))!;
/** The Original with every label field confirmed and signed off (test data, not real facts). */
const labelled = (overrides: Partial<Product> = {}): Product => ({
  ...original,
  ingredients: verified(["Almonds", "Cashews"]),
  allergens: verified({ contains: ["Almonds", "Cashews"] }),
  storage: verified("Store in a cool, dry place."),
  tcs: verified("non-tcs" as const),
  recipeVersion: "test-1",
  review: { label: true, safety: true },
  ...overrides,
});
const priced = (overrides: Partial<Product> = {}): Product => ({
  ...labelled(),
  availability: "online",
  variants: [{ ...original.variants[0], price: verified({ amountCents: 1200, currency: "USD" as const }) }],
  ...overrides,
});

describe("buildCatalog", () => {
  it("is empty on the real site while commerce is off", async () => {
    expect(await getCatalog()).toEqual([]);
  });

  it("lists a published, online product with a verified price", () => {
    expect(buildCatalog([priced()], { commerceEnabled: true })).toEqual([
      {
        sku: "BOS-ORIGINAL-4OZ",
        productSlug: "the-original",
        name: "The Original",
        category: "Mixed Nut Butter",
        sizeLabel: "4 oz (113 g)",
        unitAmountCents: 1200,
        currency: "USD",
        recipeVersion: "test-1",
        image: expect.objectContaining({ src: "/images/products/the-original-4oz.png" }),
      },
    ]);
  });

  it("never sells at a pending price, offline, as a draft or with commerce off", () => {
    expect(buildCatalog([priced()], { commerceEnabled: false })).toEqual([]);
    expect(buildCatalog([{ ...priced(), variants: original.variants }], { commerceEnabled: true })).toEqual([]);
    expect(buildCatalog([priced({ availability: "farmers-markets" })], { commerceEnabled: true })).toEqual([]);
    expect(buildCatalog([priced({ availability: "coming-soon" })], { commerceEnabled: true })).toEqual([]);
    expect(buildCatalog([priced({ status: "draft" })], { commerceEnabled: true })).toEqual([]);
  });
});

describe("missingForOnlineSale", () => {
  it("lists everything the real Original still needs", () => {
    expect(missingForOnlineSale(original)).toEqual([
      "ingredients",
      "allergens",
      "storage instructions",
      "TCS classification",
      "recipe version",
      "label approval",
      "safety review",
    ]);
    expect(missingForOnlineSale(labelled())).toEqual([]);
  });

  it("keeps a product off sale until every label field and sign-off is in place", () => {
    const blockers: Partial<Product>[] = [
      { ingredients: original.ingredients },
      { allergens: original.allergens },
      { storage: original.storage },
      { tcs: verified("tcs" as const) },
      { recipeVersion: undefined },
      { review: { label: false, safety: true } },
      { review: { label: true, safety: false } },
    ];
    for (const blocker of blockers) {
      expect(buildCatalog([priced(blocker)], { commerceEnabled: true })).toEqual([]);
    }
  });
});

describe("sanitizeBag", () => {
  it("drops anything malformed", () => {
    expect(sanitizeBag("nope")).toEqual([]);
    expect(sanitizeBag(null)).toEqual([]);
    expect(
      sanitizeBag([
        null,
        { sku: 5, quantity: 1 },
        { sku: "BOS-X", quantity: "2" },
        { sku: "<script>", quantity: 1 },
        { sku: "BOS-X", quantity: 0 },
        { sku: "BOS-X", quantity: -3 },
        { sku: "BOS-X", quantity: Number.NaN },
      ]),
    ).toEqual([]);
  });

  it("merges duplicates, truncates fractions and caps quantities", () => {
    expect(
      sanitizeBag([
        { sku: "BOS-A", quantity: 2.7 },
        { sku: "BOS-A", quantity: 3 },
        { sku: "BOS-B", quantity: 500 },
      ]),
    ).toEqual([
      { sku: "BOS-A", quantity: 5 },
      { sku: "BOS-B", quantity: MAX_QUANTITY },
    ]);
  });

  it("caps the number of lines", () => {
    const many = Array.from({ length: MAX_LINES + 5 }, (_, i) => ({ sku: `BOS-${i}`, quantity: 1 }));
    expect(sanitizeBag(many)).toHaveLength(MAX_LINES);
  });
});

describe("priceBag", () => {
  const catalog = buildCatalog([priced()], { commerceEnabled: true });

  it("prices from the catalog, never from the bag", () => {
    const result = priceBag([{ sku: "BOS-ORIGINAL-4OZ", quantity: 3, unitAmountCents: 1 } as never], catalog);
    expect(result.lines[0]).toMatchObject({ quantity: 3, unitAmountCents: 1200, lineTotalCents: 3600 });
    expect(result.subtotalCents).toBe(3600);
    expect(result.itemCount).toBe(3);
  });

  it("reports items that can't be bought", () => {
    const result = priceBag(
      [
        { sku: "BOS-ORIGINAL-4OZ", quantity: 1 },
        { sku: "BOS-CHOCOLATE-4OZ", quantity: 2 },
      ],
      catalog,
    );
    expect(result.unavailable).toEqual(["BOS-CHOCOLATE-4OZ"]);
    expect(result.subtotalCents).toBe(1200);
  });
});
