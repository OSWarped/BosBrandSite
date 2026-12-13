import type { z } from "zod";
import { pending } from "./helpers";
import type { product } from "./schema";

/**
 * Product catalog. To add a product: copy an entry, give it a unique slug,
 * and keep `status: "draft"` until it is ready to be shown publicly.
 * Prices, nutrition, allergens, full ingredients, storage and TCS status stay
 * `pending` until confirmed. A product can't be sold online until every label
 * field is verified and `review.label` and `review.safety` are true (see
 * docs/content-guide.md, “Sell a product online”).
 */
export const products = [
  {
    slug: "the-original",
    status: "published",
    name: "The Original",
    category: "Mixed Nut Butter",
    shortDescription:
      "A thoughtfully crafted blend of almonds, cashews, macadamias and coconut. Rich in flavor, simple by design.",
    description: [
      "A thoughtfully crafted blend of almonds, cashews, macadamias and coconut. Rich in flavor, simple by design.",
      "The Original began in a family kitchen in Fulshear, Texas, with a simple goal: a mixed nut butter made from thoughtfully selected ingredients and a straightforward recipe.",
    ],
    featuredIngredients: ["almonds", "cashews", "macadamias", "coconut"],
    ingredients: pending("Awaiting final recipe confirmation", [
      "Almonds",
      "Cashews",
      "Macadamias",
      "Coconut",
      "Chia seeds",
      "Flax seeds",
      "Salt",
    ]),
    allergens: pending("Allergen statement must be confirmed against the final label"),
    nutrition: pending("Nutrition Facts panel not yet available"),
    storage: pending("Storage instructions must be verified (food safety)"),
    tcs: pending("Product safety validation must confirm non-TCS"),
    review: { label: false, safety: false },
    qrCode: "original",
    suggestedUses: [
      "Blended into smoothies",
      "Swirled into yogurt bowls",
      "Spread on toast or crackers",
      "Paired with sliced apples",
    ],
    images: [
      {
        kind: "image",
        src: "/images/products/the-original-4oz.png",
        alt: "A 4 oz jar of Bo’s The Original Mixed Nut Butter with a gold lid and navy label featuring Bo the dapple dachshund",
        width: 1122,
        height: 1402,
      },
    ],
    variants: [
      {
        sku: "BOS-ORIGINAL-4OZ",
        sizeLabel: "4 oz (113 g)",
        netWeightGrams: 113,
        price: pending("Pricing not finalized"),
        inventory: { tracked: false },
      },
    ],
    availability: "farmers-markets",
    relatedRecipes: ["blueberry-muffin-smoothie", "chocolate-nut-butter-smoothie", "nut-butter-yogurt-bowl"],
    seo: {
      title: "The Original Mixed Nut Butter",
      description:
        "Bo’s The Original: a mixed nut butter made with almonds, cashews, macadamias and coconut. Made in Fulshear, Texas.",
    },
  },

  // --- Future flavors: drafts, never shown publicly until released ----------
  {
    slug: "chocolate",
    status: "draft",
    name: "Chocolate",
    category: "Mixed Nut Butter",
    shortDescription: "Working concept — name, recipe and description to be confirmed.",
    description: ["Working concept — not yet released."],
    featuredIngredients: [],
    ingredients: pending("Recipe in development"),
    allergens: pending("Recipe in development"),
    nutrition: pending("Recipe in development"),
    storage: pending("Recipe in development"),
    tcs: pending("Recipe in development"),
    suggestedUses: [],
    images: [{ kind: "placeholder", label: "Chocolate", needed: "Product photography", aspect: "portrait" }],
    variants: [
      {
        sku: "BOS-CHOCOLATE-4OZ",
        sizeLabel: "4 oz (113 g)",
        netWeightGrams: 113,
        price: pending("Not priced"),
        inventory: { tracked: false },
      },
    ],
    availability: "coming-soon",
    relatedRecipes: [],
  },
  {
    slug: "cinnamon",
    status: "draft",
    name: "Cinnamon",
    category: "Mixed Nut Butter",
    shortDescription: "Working concept — name, recipe and description to be confirmed.",
    description: ["Working concept — not yet released."],
    featuredIngredients: [],
    ingredients: pending("Recipe in development"),
    allergens: pending("Recipe in development"),
    nutrition: pending("Recipe in development"),
    storage: pending("Recipe in development"),
    tcs: pending("Recipe in development"),
    suggestedUses: [],
    images: [{ kind: "placeholder", label: "Cinnamon", needed: "Product photography", aspect: "portrait" }],
    variants: [
      {
        sku: "BOS-CINNAMON-4OZ",
        sizeLabel: "4 oz (113 g)",
        netWeightGrams: 113,
        price: pending("Not priced"),
        inventory: { tracked: false },
      },
    ],
    availability: "coming-soon",
    relatedRecipes: [],
  },
] satisfies z.input<typeof product>[];

