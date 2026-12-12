import type { z } from "zod";
import type { ingredient } from "./schema";

/**
 * Signature ingredients featured on the jar. These are a highlight, not the
 * complete ingredient statement — that lives on each product.
 * Descriptions are flavor/texture notes only: no nutritional or health claims.
 */
export const ingredients = [
  {
    id: "almonds",
    name: "Almonds",
    description: "A familiar, toasty backbone.",
    image: {
      kind: "placeholder",
      label: "Almonds",
      needed: "Ingredient photograph: whole almonds, styled to match packaging",
      aspect: "square",
    },
  },
  {
    id: "cashews",
    name: "Cashews",
    description: "Soft, creamy and mellow.",
    image: {
      kind: "placeholder",
      label: "Cashews",
      needed: "Ingredient photograph: whole cashews, styled to match packaging",
      aspect: "square",
    },
  },
  {
    id: "macadamias",
    name: "Macadamias",
    description: "Rich and buttery.",
    image: {
      kind: "placeholder",
      label: "Macadamias",
      needed: "Ingredient photograph: macadamia nuts, styled to match packaging",
      aspect: "square",
    },
  },
  {
    id: "coconut",
    name: "Coconut",
    description: "A subtle, rounded finish.",
    image: {
      kind: "placeholder",
      label: "Coconut",
      needed: "Ingredient photograph: coconut, styled to match packaging",
      aspect: "square",
    },
  },
] satisfies z.input<typeof ingredient>[];
