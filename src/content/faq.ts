import type { z } from "zod";
import { pending, verified } from "./helpers";
import type { faq } from "./schema";

/**
 * FAQ. Only `verified` answers are published. Answers about shelf life, food
 * safety, storage and dietary suitability must stay pending until confirmed.
 */
export const faqs = [
  {
    id: "what-is-mixed-nut-butter",
    category: "product",
    question: "What is mixed nut butter?",
    answer: verified(
      "Mixed nut butter is made by blending more than one kind of nut, rather than a single variety. Bo’s The Original combines almonds, cashews, macadamias and coconut.",
    ),
  },
  {
    id: "what-ingredients",
    category: "ingredients",
    question: "What ingredients are used?",
    answer: pending("Full ingredient list awaiting final recipe confirmation"),
  },
  {
    id: "oil-separation",
    category: "product",
    question: "Does natural oil separation occur?",
    answer: pending("Must be confirmed by Bo’s from production experience"),
  },
  {
    id: "storage",
    category: "storage",
    question: "How should the product be stored?",
    answer: pending("Storage guidance must be verified (food safety)"),
  },
  {
    id: "where-to-buy",
    category: "buying",
    question: "Where can I purchase Bo’s products?",
    answer: verified(
      "We’re introducing Bo’s at local farmers markets. Check our Find Us page for upcoming dates and locations, or join our email list to hear where we’ll be next.",
    ),
  },
  {
    id: "shipping",
    category: "buying",
    question: "Do you ship?",
    answer: verified(
      "Not at this time. Bo’s operates under the Texas Cottage Food Law, so our products aren’t shipped or mailed. You’ll find us in person, close to home.",
    ),
  },
  {
    id: "allergens",
    category: "ingredients",
    question: "What allergens are present?",
    answer: pending("Allergen statement must be confirmed against the final label"),
  },
  {
    id: "more-flavors",
    category: "company",
    question: "Are additional flavors planned?",
    answer: verified(
      "We hope to introduce additional flavors in the future. Join our email list to be the first to hear about anything new.",
    ),
  },
] satisfies z.input<typeof faq>[];
