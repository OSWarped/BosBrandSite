import type { ReactNode } from "react";
import { Pending } from "@/components/ui/Pending";
import type { Ingredient, Product } from "@/content/schema";
import { availabilityLabel, formatMoney, listToSentence } from "@/lib/format";

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-navy/15 py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className="label-caps pt-0.5 text-[0.75rem] text-navy">{term}</dt>
      <dd className="text-ink-muted">{children}</dd>
    </div>
  );
}

/**
 * Product fact sheet. Every unverified fact falls back to neutral wording;
 * allergens fall back to what the label itself states.
 */
export function ProductFacts({ product, ingredients }: { product: Product; ingredients: Ingredient[] }) {
  const variant = product.variants[0];
  const featuredNames = ingredients.map((i) => i.name.toLowerCase());

  return (
    <dl className="border-b border-navy/15">
      {ingredients.length > 0 && <Row term="Featured">{listToSentence(ingredients.map((i) => i.name))}</Row>}
      <Row term="Ingredients">
        <Pending value={product.ingredients} fallback="Complete ingredient list coming soon.">
          {(all) => `${listToSentence(all)}.`}
        </Pending>
      </Row>
      <Row term="Allergens">
        <Pending
          value={product.allergens}
          fallback={
            featuredNames.length > 0
              ? `Made with ${listToSentence(featuredNames)}. A full allergen statement is coming soon; always check the jar label.`
              : "Allergen statement coming soon; always check the jar label."
          }
        >
          {(a) => a.statement ?? `Contains ${listToSentence(a.contains)}.`}
        </Pending>
      </Row>
      {product.suggestedUses.length > 0 && <Row term="Try it">{product.suggestedUses.join(" · ")}</Row>}
      <Row term="Size">{product.variants.map((v) => v.sizeLabel).join(" · ")}</Row>
      <Row term="Price">
        <Pending value={variant.price} fallback="Pricing coming soon">
          {(price) => formatMoney(price)}
        </Pending>
      </Row>
      <Row term="Availability">{availabilityLabel[product.availability]}</Row>
    </dl>
  );
}
