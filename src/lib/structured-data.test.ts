import { describe, expect, it } from "vitest";
import { pending, verified } from "@/content/helpers";
import type { Market, MarketEvent, Product, Recipe } from "@/content/schema";
import { content, getProduct, getSite } from "@/lib/content";
import {
  breadcrumbLd,
  marketEventLd,
  organizationLd,
  productLd,
  recipeLd,
  serializeJsonLd,
  texasOffset,
} from "./structured-data";

const ctx = { baseUrl: new URL("https://example.com") };
const original = (await getProduct("the-original"))!;

describe("organizationLd", () => {
  it("publishes verified facts and omits pending ones", () => {
    const org = organizationLd(getSite(), ctx);
    expect(org).toMatchObject({
      "@type": "Organization",
      name: "Bo’s",
      url: "https://example.com/",
      slogan: "Short on Ingredients. Long on Flavor.",
      foundingDate: "2026",
      address: { addressLocality: "Fulshear", addressRegion: "TX", addressCountry: "US" },
    });
    // Legal name, email and social accounts are still pending.
    expect(org).not.toHaveProperty("legalName");
    expect(org).not.toHaveProperty("email");
    expect(org).not.toHaveProperty("sameAs");
  });

  it("adds them once verified", () => {
    const site = {
      ...getSite(),
      legalName: verified("Example LLC"),
      contact: { ...getSite().contact, email: verified("hello@example.com") },
      social: verified([{ network: "instagram" as const, url: "https://instagram.com/example", handle: "@example" }]),
    };
    expect(organizationLd(site, ctx)).toMatchObject({
      legalName: "Example LLC",
      email: "hello@example.com",
      sameAs: ["https://instagram.com/example"],
    });
  });
});

describe("productLd", () => {
  it("describes The Original without an offer while the price is pending", () => {
    const ld = productLd(original, ctx, { commerceEnabled: false });
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "The Original Mixed Nut Butter",
      brand: { name: "Bo’s" },
      sku: "BOS-ORIGINAL-4OZ",
      image: ["https://example.com/images/products/the-original-4oz.png"],
      weight: { value: 113, unitCode: "GRM" },
    });
    expect(ld).not.toHaveProperty("offers");
  });

  const priced = (availability: Product["availability"]): Product => ({
    ...original,
    availability,
    variants: [{ ...original.variants[0], price: verified({ amountCents: 1200, currency: "USD" as const }) }],
  });

  it("adds an in-store offer once a market price is verified", () => {
    expect(productLd(priced("farmers-markets"), ctx, { commerceEnabled: false }).offers).toMatchObject({
      price: "12.00",
      priceCurrency: "USD",
      availability: "https://schema.org/InStoreOnly",
    });
  });

  it("never claims online availability while commerce is off", () => {
    expect(productLd(priced("online"), ctx, { commerceEnabled: false })).not.toHaveProperty("offers");
    expect(productLd(priced("online"), ctx, { commerceEnabled: true }).offers).toMatchObject({
      availability: "https://schema.org/InStock",
    });
  });
});

describe("recipeLd", () => {
  it("emits nothing for recipes that are not fully approved", () => {
    for (const recipe of content.recipes) expect(recipeLd(recipe, ctx)).toBeNull();
  });

  it("emits nothing if any quantity is still pending", () => {
    const recipe: Recipe = {
      ...content.recipes[0],
      ingredients: verified([
        { name: "banana", quantity: verified("1") },
        { name: "milk", quantity: pending("untested") },
      ]),
      instructions: verified(["Blend."]),
      prepTimeMinutes: verified(5),
      servings: verified("1"),
    };
    expect(recipeLd(recipe, ctx)).toBeNull();
  });

  it("describes a complete recipe", () => {
    const recipe: Recipe = {
      ...content.recipes[0],
      ingredients: verified([
        { name: "frozen banana", quantity: verified("1") },
        { name: "The Original", quantity: verified("2 tbsp"), productSlug: "the-original" },
      ]),
      instructions: verified(["Add everything to a blender.", "Blend until smooth."]),
      prepTimeMinutes: verified(5),
      servings: verified("1 smoothie"),
    };
    expect(recipeLd(recipe, ctx)).toMatchObject({
      "@type": "Recipe",
      prepTime: "PT5M",
      recipeYield: "1 smoothie",
      recipeIngredient: ["1 frozen banana", "2 tbsp The Original"],
      recipeInstructions: [
        { "@type": "HowToStep", position: 1, text: "Add everything to a blender." },
        { "@type": "HowToStep", position: 2, text: "Blend until smooth." },
      ],
    });
  });
});

describe("market events", () => {
  const market: Market = {
    id: "fulshear-market",
    status: "published",
    name: "Example Market",
    address: { street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441" },
  };
  const event = (overrides: Partial<MarketEvent>) => ({
    id: "e1",
    marketId: market.id,
    date: "2027-07-10",
    startTime: "08:00",
    endTime: "12:00",
    status: "scheduled" as const,
    products: [],
    market,
    ...overrides,
  });

  it("uses Texas daylight and standard time offsets", () => {
    expect(texasOffset("2027-07-10", "08:00")).toBe("-05:00");
    expect(texasOffset("2027-01-09", "08:00")).toBe("-06:00");
  });

  it("describes a scheduled market appearance", () => {
    expect(marketEventLd(event({}), ctx)).toMatchObject({
      "@type": "Event",
      name: "Bo’s at Example Market",
      startDate: "2027-07-10T08:00:00-05:00",
      endDate: "2027-07-10T12:00:00-05:00",
      eventStatus: "https://schema.org/EventScheduled",
      location: { name: "Example Market", address: { postalCode: "77441" } },
    });
  });

  it("marks cancellations and skips tentative dates", () => {
    expect(marketEventLd(event({ status: "cancelled" }), ctx)?.eventStatus).toBe("https://schema.org/EventCancelled");
    expect(marketEventLd(event({ status: "tentative" }), ctx)).toBeNull();
  });
});

describe("serializeJsonLd", () => {
  it("cannot close the script tag early", () => {
    const out = serializeJsonLd([{ "@type": "Thing", name: "</script><script>alert(1)</script>" }]);
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });

  it("uses @graph for several nodes", () => {
    const out = JSON.parse(serializeJsonLd([breadcrumbLd([{ name: "Recipes", path: "/recipes" }], ctx), { "@type": "Thing" }]));
    expect(out["@context"]).toBe("https://schema.org");
    expect(out["@graph"]).toHaveLength(2);
    expect(out["@graph"][0].itemListElement[0]).toEqual({
      "@type": "ListItem",
      position: 1,
      name: "Recipes",
      item: "https://example.com/recipes",
    });
  });
});
