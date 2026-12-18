import "server-only";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { buildCatalog } from "@/lib/commerce/catalog";
import { loadFulfillment, loadZipOutlines } from "@/lib/delivery-settings";
import { loadMarkets } from "@/lib/markets";
import { loadProducts } from "@/lib/products";
import { loadRecipes } from "@/lib/recipes";
import { faqs as rawFaqs } from "@/content/faq";
import { e2eProduct } from "@/content/fixtures/e2e";
import { ingredients as rawIngredients } from "@/content/ingredients";
import { media as rawMedia } from "@/content/media";
import { marketEvents as rawEvents, markets as rawMarkets, retailPartners as rawPartners } from "@/content/markets";
import { products as rawProducts } from "@/content/products";
import { recipes as rawRecipes } from "@/content/recipes";
import * as schema from "@/content/schema";
import { site as rawSite } from "@/content/site";
import { story as rawStory } from "@/content/story";

/**
 * The only way pages read content. Content is validated once at load time
 * (an invalid edit fails the build), and drafts are filtered out unless
 * PREVIEW_DRAFTS is enabled.
 *
 * Products are the exception: they can come from the database
 * (PRODUCT_SOURCE), so their getters are async and read through
 * src/lib/products.ts. Markets, market dates and recipes follow the same
 * source (src/lib/markets.ts, src/lib/recipes.ts). `content.products`,
 * `content.markets` and `content.recipes` are always the validated file copies.
 */
// Automated commerce tests only (CONTENT_FIXTURES=e2e is refused on deployments).
const fixtures = getEnv().CONTENT_FIXTURES === "e2e";

export const content = {
  site: schema.siteSettings.parse(rawSite),
  ingredients: z.array(schema.ingredient).parse(rawIngredients),
  products: z.array(schema.product).parse(fixtures ? rawProducts.map(e2eProduct) : rawProducts),
  recipes: z.array(schema.recipe).parse(rawRecipes),
  markets: z.array(schema.market).parse(rawMarkets),
  marketEvents: z.array(schema.marketEvent).parse(rawEvents),
  retailPartners: z.array(schema.retailPartner).parse(rawPartners),
  faqs: z.array(schema.faq).parse(rawFaqs),
  story: z.array(schema.storySection).parse(rawStory),
  media: z.object({ bo: schema.imageAsset, marketBooth: schema.imageAsset, family: schema.imageAsset }).parse(rawMedia),
};

const visible = <T extends { status: "published" | "draft" }>(items: T[]) =>
  features.previewDrafts ? items : items.filter((i) => i.status === "published");

// --- Site ------------------------------------------------------------------

export const getSite = () => content.site;

export const getMedia = () => content.media;

/** Business time zone for market dates. */
export const TIME_ZONE = "America/Chicago";

/** Today's date (YYYY-MM-DD) in Texas. */
export function todayInTexas(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

export function getActiveAnnouncements(today: string = todayInTexas()) {
  return content.site.announcements.filter(
    (a) => a.active && (!a.startsOn || a.startsOn <= today) && (!a.endsOn || a.endsOn >= today),
  );
}

// --- Products & ingredients ------------------------------------------------

export const getProducts = async () => visible(await loadProducts());

export const getProduct = async (slug: string) => (await getProducts()).find((p) => p.slug === slug);

export const getFeaturedProduct = () => getProduct("the-original");

export const getIngredients = () => content.ingredients;

export function getFeaturedIngredients(product: schema.Product) {
  return product.featuredIngredients
    .map((id) => content.ingredients.find((i) => i.id === id))
    .filter((i): i is schema.Ingredient => Boolean(i));
}

/** Variants that can be bought online right now (empty while commerce is off). */
export const getCatalog = async () => buildCatalog(await getProducts(), { commerceEnabled: features.commerce });

/** Delivery and pickup settings, places and dates (src/lib/delivery-settings.ts). */
export const getFulfillment = () => loadFulfillment();
export const getZipOutlines = () => loadZipOutlines();

// --- Recipes ---------------------------------------------------------------

export const getRecipes = async () => visible(await loadRecipes());

export const getRecipe = async (slug: string) => (await getRecipes()).find((r) => r.slug === slug);

export const getRecipeCategories = async () => [...new Set((await getRecipes()).flatMap((r) => r.categories))].sort();

export async function getRecipesForProduct(product: schema.Product) {
  const recipes = await getRecipes();
  return product.relatedRecipes
    .map((slug) => recipes.find((r) => r.slug === slug))
    .filter((r): r is schema.Recipe => Boolean(r));
}

/** A recipe is complete once ingredients (with quantities), steps, time and servings are verified. */
export function isRecipeComplete(recipe: schema.Recipe) {
  return (
    recipe.ingredients.status === "verified" &&
    recipe.ingredients.value.every((i) => i.quantity.status === "verified") &&
    recipe.instructions.status === "verified" &&
    recipe.prepTimeMinutes.status === "verified" &&
    recipe.servings.status === "verified"
  );
}

/** Serializable recipe data for cards and client-side search. */
export function toRecipeSummary(recipe: schema.Recipe) {
  return {
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    categories: recipe.categories,
    featuredImage: recipe.featuredImage,
    complete: isRecipeComplete(recipe),
    /** Ingredient names (only when the list is verified) to improve search. */
    ingredientNames: recipe.ingredients.status === "verified" ? recipe.ingredients.value.map((i) => i.name) : [],
  };
}

// --- Markets & retail ------------------------------------------------------

/** Markets shown on the site (hidden ones only with PREVIEW_DRAFTS). */
export const getMarkets = async () => visible((await loadMarkets()).markets);

/**
 * Dates from today onward at shown markets (including cancelled ones, so
 * cancellations are announced), soonest first.
 */
export async function getUpcomingEvents(today: string = todayInTexas()) {
  const [{ events }, markets] = await Promise.all([loadMarkets(), getMarkets()]);
  return upcomingEvents(events, markets, today);
}

/** The pure part of getUpcomingEvents, for tests. */
export function upcomingEvents(events: schema.MarketEvent[], markets: schema.Market[], today: string) {
  const byId = new Map(markets.map((m) => [m.id, m]));
  return events
    .filter((e) => e.date >= today && byId.has(e.marketId))
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
    .map((event) => ({ ...event, market: byId.get(event.marketId)! }));
}

/** A market's directions link: its own, or a map search for its address. */
export const directionsFor = (m: schema.Market) =>
  m.directionsUrl ??
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${m.name}, ${m.address.street}, ${m.address.city}, ${m.address.state} ${m.address.postalCode}`,
  )}`;

export const getRetailPartners = () => content.retailPartners;

// --- FAQ & story -----------------------------------------------------------

/** Only FAQs with verified answers are ever returned. */
export const getPublishedFaqs = () =>
  content.faqs.filter((f): f is schema.Faq & { answer: { status: "verified"; value: string } } =>
    f.answer.status === "verified",
  );

export const getStory = () => content.story;
