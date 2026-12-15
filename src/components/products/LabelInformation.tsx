import type { ReactNode } from "react";
import { Pending } from "@/components/ui/Pending";
import type { Product } from "@/content/schema";
import { listToSentence } from "@/lib/format";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-cream/15 py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className="label-caps pt-0.5 text-[0.75rem] text-cream">{term}</dt>
      <dd className="text-cream/75">{children}</dd>
    </div>
  );
}

/**
 * The product's label information, as customers must be able to read it
 * before paying (Texas Cottage Food Law). Deliberately leaves out the
 * operator's address: that is given after payment, never on the website.
 * Unconfirmed fields show neutral wording, and the product can't be sold
 * online until every field here is confirmed.
 */
export function LabelInformation({ product, cottage }: { product: Product; cottage: boolean }) {
  return (
    <section id="label-information" aria-labelledby="label-information-title" className="scroll-mt-32">
      <h2 id="label-information-title" className="font-serif text-title">
        Label information
      </h2>
      <dl className="mt-4 border-b border-cream/15">
        <Row term="Product">
          {product.name} {product.category}
        </Row>
        <Row term="Made by">Bo’s</Row>
        <Row term="Ingredients">
          <Pending value={product.ingredients} fallback="Complete ingredient list coming soon. Please check the jar label.">
            {(all) => `${listToSentence(all)}.`}
          </Pending>
        </Row>
        <Row term="Allergens">
          <Pending value={product.allergens} fallback="Allergen statement coming soon. Please check the jar label.">
            {(a) => (
              <>
                <span className="font-semibold text-cream">{a.statement ?? `Contains ${listToSentence(a.contains)}.`}</span>
                {a.crossContact && <span className="mt-1 block">{a.crossContact}</span>}
              </>
            )}
          </Pending>
        </Row>
        <Row term="Net weight">{product.variants.map((v) => v.sizeLabel).join(" · ")}</Row>
        <Row term="Storage">
          <Pending value={product.storage} fallback="Storage instructions coming soon. Please check the jar label.">
            {(text) => text}
          </Pending>
        </Row>
      </dl>
      {cottage && <p className="mt-6 border border-cream/30 p-4 text-sm font-semibold text-cream">{COTTAGE_FOOD_DISCLOSURE}</p>}
    </section>
  );
}
