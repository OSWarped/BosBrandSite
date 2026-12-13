import type { ImageAsset, Market, MarketEvent, Product, Recipe, SiteSettings } from "@/content/schema";

/**
 * schema.org structured data (JSON-LD) for search engines.
 *
 * Same integrity rule as the rest of the site: only verified facts are
 * emitted. Pending values (price, legal name, email, social accounts, recipe
 * quantities…) are left out entirely rather than guessed, so some rich
 * results (Product offers, Recipe cards) only appear once the business
 * confirms the underlying facts.
 */

export type JsonLdNode = { "@type": string; [key: string]: unknown };

const SCHEMA = "https://schema.org";
const TIME_ZONE = "America/Chicago";

type Ctx = { baseUrl: URL };

const abs = (ctx: Ctx, path: string) => new URL(path, ctx.baseUrl).toString();
const orgId = (ctx: Ctx) => abs(ctx, "/#organization");

const realImages = (ctx: Ctx, assets: ImageAsset[]) =>
  assets.flatMap((a) => (a.kind === "image" ? [abs(ctx, a.src)] : []));

/** Serialize for a <script type="application/ld+json"> without allowing `</script>` breakout. */
export function serializeJsonLd(nodes: JsonLdNode[]): string {
  const doc = nodes.length === 1 ? { "@context": SCHEMA, ...nodes[0] } : { "@context": SCHEMA, "@graph": nodes };
  return JSON.stringify(doc).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function organizationLd(site: SiteSettings, ctx: Ctx): JsonLdNode {
  return {
    "@type": "Organization",
    "@id": orgId(ctx),
    name: site.name,
    ...(site.legalName.status === "verified" && { legalName: site.legalName.value }),
    url: abs(ctx, "/"),
    logo: abs(ctx, "/branding/03_Round_Emblem.svg"),
    slogan: site.tagline,
    foundingDate: String(site.foundedYear),
    address: {
      "@type": "PostalAddress",
      addressLocality: site.location.city,
      addressRegion: site.location.state,
      addressCountry: "US",
    },
    ...(site.contact.email.status === "verified" && { email: site.contact.email.value }),
    ...(site.social.status === "verified" &&
      site.social.value.length > 0 && { sameAs: site.social.value.map((s) => s.url) }),
  };
}

export function websiteLd(site: SiteSettings, ctx: Ctx): JsonLdNode {
  return {
    "@type": "WebSite",
    "@id": abs(ctx, "/#website"),
    name: site.name,
    url: abs(ctx, "/"),
    publisher: { "@id": orgId(ctx) },
    inLanguage: "en-US",
  };
}

const ITEM_AVAILABILITY: Partial<Record<Product["availability"], string>> = {
  online: `${SCHEMA}/InStock`,
  "farmers-markets": `${SCHEMA}/InStoreOnly`,
  "sold-out": `${SCHEMA}/SoldOut`,
};

export function productLd(product: Product, ctx: Ctx, opts: { commerceEnabled: boolean }): JsonLdNode {
  const url = abs(ctx, `/products/${product.slug}`);
  const variant = product.variants[0];
  const images = realImages(ctx, product.images);

  // An Offer needs a confirmed price. Online availability is only claimed when commerce is live.
  let offers: JsonLdNode | undefined;
  const availability =
    product.availability === "online" && !opts.commerceEnabled ? undefined : ITEM_AVAILABILITY[product.availability];
  if (variant.price.status === "verified" && availability) {
    offers = {
      "@type": "Offer",
      price: (variant.price.value.amountCents / 100).toFixed(2),
      priceCurrency: variant.price.value.currency,
      availability,
      url,
      seller: { "@id": orgId(ctx) },
    };
  }

  return {
    "@type": "Product",
    "@id": `${url}#product`,
    name: `${product.name} ${product.category}`,
    description: product.shortDescription,
    url,
    ...(images.length > 0 && { image: images }),
    brand: { "@type": "Brand", name: "Bo’s" },
    manufacturer: { "@id": orgId(ctx) },
    category: product.category,
    sku: variant.sku,
    weight: { "@type": "QuantitativeValue", value: variant.netWeightGrams, unitCode: "GRM" },
    ...(offers && { offers }),
  };
}

/**
 * Recipe markup is only emitted once the recipe is fully approved — quantities,
 * steps, prep time and servings — so draft quantities never reach search engines.
 */
export function recipeLd(recipe: Recipe, ctx: Ctx): JsonLdNode | null {
  const { ingredients, instructions, prepTimeMinutes, servings } = recipe;
  if (
    ingredients.status !== "verified" ||
    instructions.status !== "verified" ||
    prepTimeMinutes.status !== "verified" ||
    servings.status !== "verified"
  ) {
    return null;
  }
  const lines: string[] = [];
  for (const line of ingredients.value) {
    if (line.quantity.status !== "verified") return null;
    lines.push(`${line.quantity.value} ${line.name}`);
  }

  const url = abs(ctx, `/recipes/${recipe.slug}`);
  const images = realImages(ctx, [recipe.featuredImage]);
  return {
    "@type": "Recipe",
    "@id": `${url}#recipe`,
    name: recipe.title,
    description: recipe.description,
    url,
    ...(images.length > 0 && { image: images }),
    author: { "@id": orgId(ctx) },
    recipeCategory: recipe.categories[0],
    keywords: recipe.categories.join(", "),
    recipeYield: servings.value,
    prepTime: `PT${prepTimeMinutes.value}M`,
    recipeIngredient: lines,
    recipeInstructions: instructions.value.map((text, i) => ({ "@type": "HowToStep", position: i + 1, text })),
  };
}

export function breadcrumbLd(items: { name: string; path: string }[], ctx: Ctx): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: abs(ctx, item.path),
    })),
  };
}

/** UTC offset (e.g. "-05:00") for a local Texas date and time, DST-aware. */
export function texasOffset(date: string, time: string): string {
  // Interpret the wall-clock time as UTC, then ask what offset Chicago observes at that moment.
  // A guess within a few hours of the true instant is enough to land on the right side of a DST change.
  const guess = new Date(`${date}T${time}:00Z`);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" })
    .formatToParts(guess)
    .find((p) => p.type === "timeZoneName")?.value;
  const match = name?.match(/GMT([+-]\d{2}:\d{2})/);
  return match ? match[1] : "-06:00";
}

/** A confirmed farmers market appearance. Tentative dates are not published as events. */
export function marketEventLd(event: MarketEvent & { market: Market }, ctx: Ctx): JsonLdNode | null {
  if (event.status === "tentative") return null;
  const { market } = event;
  return {
    "@type": "Event",
    name: `Bo’s at ${market.name}`,
    startDate: `${event.date}T${event.startTime}:00${texasOffset(event.date, event.startTime)}`,
    endDate: `${event.date}T${event.endTime}:00${texasOffset(event.date, event.endTime)}`,
    eventStatus: event.status === "cancelled" ? `${SCHEMA}/EventCancelled` : `${SCHEMA}/EventScheduled`,
    eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    location: {
      "@type": "Place",
      name: market.name,
      address: {
        "@type": "PostalAddress",
        streetAddress: market.address.street,
        addressLocality: market.address.city,
        addressRegion: market.address.state,
        postalCode: market.address.postalCode,
        addressCountry: "US",
      },
    },
    // Bo’s is a vendor at the market, not its organizer, so no `organizer` is claimed.
    url: abs(ctx, "/find-us"),
    ...(event.note && { description: event.note }),
  };
}
