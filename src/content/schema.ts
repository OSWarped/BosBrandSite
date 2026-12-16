import { z } from "zod";

/**
 * Content schemas for everything the business edits: products, recipes,
 * markets, FAQ, story and site settings.
 *
 * Content-integrity rule: any business fact that has not been confirmed by
 * Bo’s is stored as `pending(...)`. Pending values are NEVER rendered on the
 * public site; components show neutral “coming soon” wording instead. An
 * optional `draft` may be kept for internal reference and is only shown in
 * development, clearly badged.
 */

// ---------------------------------------------------------------------------
// Verified / pending values
// ---------------------------------------------------------------------------

export const verifiable = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("verified"), value }),
    z.object({
      status: z.literal("pending"),
      /** What is needed to verify this, e.g. “Awaiting final recipe”. */
      note: z.string().min(1),
      /** Internal working value — never rendered in production. */
      draft: value.optional(),
    }),
  ]);

export type Verifiable<T> =
  | { status: "verified"; value: T }
  | { status: "pending"; note: string; draft?: T };

/** Publication state of a whole content item. Drafts never appear publicly. */
export const publishStatus = z.enum(["published", "draft"]);

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "lowercase-kebab-case slug");

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export const imageAsset = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("image"),
    src: z.string().startsWith("/"),
    alt: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  z.object({
    /** Asset not yet supplied — rendered as a clearly labelled placeholder. */
    kind: z.literal("placeholder"),
    label: z.string().min(1),
    /** What photography is needed, for the launch checklist. */
    needed: z.string().min(1),
    aspect: z.enum(["square", "portrait", "landscape", "wide"]).default("landscape"),
  }),
]);
export type ImageAsset = z.infer<typeof imageAsset>;

// ---------------------------------------------------------------------------
// Ingredients
// ---------------------------------------------------------------------------

export const ingredient = z.object({
  id: slug,
  name: z.string(),
  /** Short, factual description. No nutritional or health claims. */
  description: z.string().optional(),
  image: imageAsset,
});
export type Ingredient = z.infer<typeof ingredient>;

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export const availability = z.enum([
  /** Sold at markets / in person only. */
  "farmers-markets",
  /** Purchasable online (requires commerce feature). */
  "online",
  "sold-out",
  /** In development — never presented as purchasable. */
  "coming-soon",
  "discontinued",
]);
export type Availability = z.infer<typeof availability>;

export const money = z.object({
  amountCents: z.number().int().nonnegative(),
  currency: z.literal("USD"),
});
export type Money = z.infer<typeof money>;

export const nutritionFacts = z.object({
  servingSize: z.string(),
  servingsPerContainer: z.string(),
  rows: z.array(z.object({ label: z.string(), amount: z.string(), dailyValue: z.string().optional() })),
});

export const productVariant = z.object({
  sku: z.string().min(1),
  /** Display label as printed on the jar, e.g. “4 oz (113 g)”. */
  sizeLabel: z.string(),
  netWeightGrams: z.number().positive(),
  price: verifiable(money),
  inventory: z.object({
    /** When false the site never shows stock levels. */
    tracked: z.boolean(),
    quantity: z.number().int().nonnegative().optional(),
  }),
});

export const product = z.object({
  slug,
  status: publishStatus,
  name: z.string(),
  /** Category descriptor, e.g. “Mixed Nut Butter”. Not part of the company name. */
  category: z.string(),
  shortDescription: z.string(),
  description: z.array(z.string()).min(1),
  /** Ingredient ids highlighted on packaging and in marketing. */
  featuredIngredients: z.array(slug),
  /** Complete ingredient statement, in label order. */
  ingredients: verifiable(z.array(z.string())),
  /**
   * Major food allergens in this product, e.g. ["Almonds", "Cashews",
   * "Macadamia nuts", "Coconut"]. `crossContact` is an optional advisory
   * (e.g. “Made in a kitchen that also handles peanuts.”). Never claim a
   * product is free of an allergen unless that has been verified.
   */
  allergens: verifiable(
    z.object({ contains: z.array(z.string()), statement: z.string().optional(), crossContact: z.string().optional() }),
  ),
  nutrition: verifiable(nutritionFacts),
  /** Storage instructions as printed on the label, e.g. “Store in a cool, dry place.” */
  storage: verifiable(z.string()),
  /**
   * Time/temperature control for safety. Only non-TCS products can be sold
   * online at the moment (TCS foods need DSHS registration and extra labeling).
   */
  tcs: verifiable(z.enum(["non-tcs", "tcs"])),
  /** Recipe version on the current label, e.g. “2027-01”. Recorded with each online order. */
  recipeVersion: z.string().optional(),
  /** Sign-offs required before a product can be sold online. */
  review: z
    .object({
      /** The label (and the label information on this site) has been checked and approved. */
      label: z.boolean(),
      /** Product safety and storage requirements have been established. */
      safety: z.boolean(),
    })
    .default({ label: false, safety: false }),
  /** Short code for the QR code on the jar: bos.example/p/<code> sends people to this page. */
  qrCode: slug.optional(),
  suggestedUses: z.array(z.string()),
  images: z.array(imageAsset).min(1),
  variants: z.array(productVariant).min(1),
  availability,
  relatedRecipes: z.array(slug),
  seo: z.object({ title: z.string().optional(), description: z.string().optional() }).default({}),
});
export type Product = z.infer<typeof product>;
export type ProductVariant = z.infer<typeof productVariant>;

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

export const recipeIngredient = z.object({
  name: z.string(),
  /** Quantity is pending until the recipe is tested and approved. */
  quantity: verifiable(z.string()),
  /** Links the line to a Bo’s product, e.g. “the-original”. */
  productSlug: slug.optional(),
});

export const recipe = z.object({
  slug,
  status: publishStatus,
  title: z.string(),
  description: z.string(),
  categories: z.array(z.string()).min(1),
  featuredImage: imageAsset,
  /** Ingredient names; `pending` when even the list is not yet known. */
  ingredients: verifiable(z.array(recipeIngredient)),
  instructions: verifiable(z.array(z.string()).min(1)),
  prepTimeMinutes: verifiable(z.number().int().positive()),
  servings: verifiable(z.string()),
  relatedProducts: z.array(slug),
});
export type Recipe = z.infer<typeof recipe>;
export type RecipeIngredient = z.infer<typeof recipeIngredient>;

// ---------------------------------------------------------------------------
// Farmers markets, events & retail partners
// ---------------------------------------------------------------------------

const isoDate = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:mm, 24-hour");

export const address = z.object({
  street: z.string(),
  city: z.string(),
  state: z.string().length(2),
  postalCode: z.string(),
});

export const market = z.object({
  id: slug,
  /** Hidden markets, and their dates, never appear on the site. */
  status: z.enum(["published", "draft"]).default("published"),
  name: z.string(),
  description: z.string().optional(),
  address,
  /** e.g. “Saturdays, 8 am – noon”. */
  regularSchedule: z.string().optional(),
  directionsUrl: z.url().optional(),
  websiteUrl: z.url().optional(),
  image: imageAsset.optional(),
});
export type Market = z.infer<typeof market>;

export const marketEvent = z.object({
  id: slug,
  marketId: slug,
  date: isoDate,
  startTime: time,
  endTime: time,
  status: z.enum(["scheduled", "cancelled", "tentative"]),
  /** Announcement shown with the event, e.g. a cancellation reason. */
  note: z.string().optional(),
  /** Product slugs expected at this event. Empty = not specified. */
  products: z.array(slug).default([]),
});
export type MarketEvent = z.infer<typeof marketEvent>;

export const retailPartner = z.object({
  id: slug,
  name: z.string(),
  address,
  websiteUrl: z.url().optional(),
  products: z.array(slug).default([]),
});
export type RetailPartner = z.infer<typeof retailPartner>;

// ---------------------------------------------------------------------------
// Local delivery & pickup (Texas Cottage Food Law: personal delivery only)
// ---------------------------------------------------------------------------

const zip5 = z.string().regex(/^\d{5}$/, "5-digit ZIP code");

export const pickupLocation = z.object({
  id: slug,
  /** e.g. “Fulshear Farmers Market booth” or “Pickup in Fulshear (by appointment)”. */
  name: z.string(),
  /** Where and how; for pickup at home, never the address (it is sent after the order). */
  description: z.string(),
  /** Public address, only for public places such as a market. */
  address: address.optional(),
  /** Times a shopper can choose, e.g. “Saturday, 9–11 am”. */
  windows: verifiable(z.array(z.string()).min(1)),
  /** Switch a location off temporarily without deleting it. */
  enabled: z.boolean(),
});
export type PickupLocation = z.infer<typeof pickupLocation>;

export const fulfillmentSettings = z.object({
  localDelivery: z.object({
    /** Switch delivery off temporarily (FEATURE_LOCAL_DELIVERY must also be on). */
    enabled: z.boolean(),
    /** Delivery area. Checkout refuses any other ZIP code. */
    zipCodes: verifiable(z.array(zip5).min(1)),
    /** Plain-language description of the area, e.g. “Fulshear and nearby Katy”. */
    areaDescription: verifiable(z.string()),
    feeCents: verifiable(z.number().int().nonnegative()),
    minimumOrderCents: verifiable(z.number().int().nonnegative()),
    /** Days a shopper can choose, e.g. “Tuesday evening”. */
    days: verifiable(z.array(z.string()).min(1)),
  }),
  pickupLocations: z.array(pickupLocation),
});
export type FulfillmentSettings = z.infer<typeof fulfillmentSettings>;

// ---------------------------------------------------------------------------
// FAQ
// ---------------------------------------------------------------------------

export const faq = z.object({
  id: slug,
  question: z.string(),
  /** Answers about shelf life, food safety, storage or diet stay pending until verified. */
  answer: verifiable(z.string()),
  category: z.enum(["product", "ingredients", "storage", "buying", "company"]),
});
export type Faq = z.infer<typeof faq>;

// ---------------------------------------------------------------------------
// Site settings
// ---------------------------------------------------------------------------

export const announcement = z.object({
  id: slug,
  message: z.string(),
  href: z.string().optional(),
  active: z.boolean(),
  /** Optional ISO date window (inclusive). */
  startsOn: isoDate.optional(),
  endsOn: isoDate.optional(),
});
export type Announcement = z.infer<typeof announcement>;

export const socialLink = z.object({
  network: z.enum(["instagram", "facebook", "tiktok", "youtube", "pinterest", "x"]),
  url: z.url(),
  handle: z.string(),
});
export type SocialLink = z.infer<typeof socialLink>;

export const siteSettings = z.object({
  name: z.literal("Bo’s"),
  /** Registered LLC name for legal pages and copyright. Never invent it. */
  legalName: verifiable(z.string()),
  tagline: z.string(),
  foundedYear: z.number().int(),
  location: z.object({ city: z.string(), state: z.string(), region: z.string() }),
  contact: z.object({
    email: verifiable(z.email()),
    phone: verifiable(z.string()),
    mailingAddress: verifiable(address),
  }),
  social: verifiable(z.array(socialLink)),
  announcements: z.array(announcement),
});
export type SiteSettings = z.infer<typeof siteSettings>;

// ---------------------------------------------------------------------------
// Story
// ---------------------------------------------------------------------------

export const storySection = z.object({
  id: slug,
  heading: z.string(),
  /** Approved paragraphs. Use `pending` for copy the family has not written yet. */
  body: verifiable(z.array(z.string()).min(1)),
  image: imageAsset.optional(),
});
export type StorySection = z.infer<typeof storySection>;
