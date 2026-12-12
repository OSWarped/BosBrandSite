import type { z } from "zod";
import { pending, verified } from "./helpers";
import type { recipe } from "./schema";

/**
 * Recipe collection. Quantities, instructions, prep time and servings stay
 * `pending` until Bo’s has tested and approved them; the site then shows the
 * recipe as “full recipe coming soon” rather than presenting it as final.
 */
export const recipes = [
  {
    slug: "blueberry-muffin-smoothie",
    status: "published",
    title: "Blueberry Muffin Smoothie",
    description:
      "Blueberries, protein powder, almond milk and a spoonful of The Original, blended over ice.",
    categories: ["Smoothies", "Breakfast"],
    featuredImage: {
      kind: "placeholder",
      label: "Blueberry Muffin Smoothie",
      needed: "Recipe photograph: Blueberry Muffin Smoothie with a jar of The Original",
      aspect: "portrait",
    },
    ingredients: verified([
      {
        name: "Bo’s The Original Mixed Nut Butter",
        quantity: pending("Quantity to be confirmed"),
        productSlug: "the-original",
      },
      { name: "Blueberries", quantity: pending("Quantity to be confirmed") },
      { name: "Protein powder", quantity: pending("Quantity to be confirmed") },
      { name: "Almond milk", quantity: pending("Quantity to be confirmed") },
      { name: "Ice", quantity: pending("Quantity to be confirmed") },
    ]),
    instructions: pending("Preparation steps to be supplied and approved"),
    prepTimeMinutes: pending("To be confirmed"),
    servings: pending("To be confirmed"),
    relatedProducts: ["the-original"],
  },
  {
    slug: "chocolate-nut-butter-smoothie",
    status: "published",
    title: "Chocolate Nut Butter Smoothie",
    description: "A chocolatey smoothie made with The Original.",
    categories: ["Smoothies"],
    featuredImage: {
      kind: "placeholder",
      label: "Chocolate Nut Butter Smoothie",
      needed: "Recipe photograph: Chocolate Nut Butter Smoothie",
      aspect: "portrait",
    },
    ingredients: pending("Ingredient list to be supplied and approved"),
    instructions: pending("Preparation steps to be supplied and approved"),
    prepTimeMinutes: pending("To be confirmed"),
    servings: pending("To be confirmed"),
    relatedProducts: ["the-original"],
  },
  {
    slug: "nut-butter-yogurt-bowl",
    status: "published",
    title: "Nut Butter Yogurt Bowl",
    description: "A yogurt bowl finished with a generous swirl of The Original.",
    categories: ["Breakfast", "Bowls"],
    featuredImage: {
      kind: "placeholder",
      label: "Nut Butter Yogurt Bowl",
      needed: "Recipe photograph: yogurt bowl with The Original",
      aspect: "portrait",
    },
    ingredients: pending("Ingredient list to be supplied and approved"),
    instructions: pending("Preparation steps to be supplied and approved"),
    prepTimeMinutes: pending("To be confirmed"),
    servings: pending("To be confirmed"),
    relatedProducts: ["the-original"],
  },
] satisfies z.input<typeof recipe>[];
