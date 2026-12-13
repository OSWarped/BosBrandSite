import type { ReactNode } from "react";
import { Media } from "@/components/ui/Media";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { Pending } from "@/components/ui/Pending";
import { home } from "@/content/home";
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

export function FeaturedProduct({ product, ingredients }: { product: Product; ingredients: Ingredient[] }) {
  const variant = product.variants[0];
  const featuredNames = ingredients.map((i) => i.name.toLowerCase());

  return (
    <section aria-labelledby="product-title" className="bg-paper py-24 lg:py-32">
      <Container className="grid items-center gap-14 lg:grid-cols-12 lg:gap-16">
        <div data-reveal className="lg:col-span-5">
          <div className="relative border border-gold/50 bg-cream p-8 sm:p-12">
            <span aria-hidden="true" className="absolute inset-2 border border-gold/30" />
            <Media asset={product.images[0]} sizes="(min-width: 1024px) 34vw, 80vw" className="relative mx-auto max-w-sm" />
          </div>
        </div>

        <div className="lg:col-span-7">
          <Eyebrow>{home.product.eyebrow}</Eyebrow>
          <h2 id="product-title" className="mt-5 text-headline">
            {product.name}
            <span className="mt-2 block font-serif text-title text-ink-muted italic">
              {product.category} · {variant.sizeLabel}
            </span>
          </h2>

          <div className="mt-8 max-w-2xl space-y-4 text-lede text-ink-muted">
            {product.description.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>

          <dl className="mt-10 max-w-2xl border-b border-navy/15">
            <Row term="Featured">{listToSentence(ingredients.map((i) => i.name))}</Row>
            <Row term="Ingredients">
              <Pending value={product.ingredients} fallback="Complete ingredient list coming soon.">
                {(all) => `${listToSentence(all)}.`}
              </Pending>
            </Row>
            <Row term="Allergens">
              <Pending
                value={product.allergens}
                fallback={`Made with ${listToSentence(featuredNames)}. A full allergen statement is coming soon; always check the jar label.`}
              >
                {(a) => a.statement ?? `Contains ${listToSentence(a.contains)}.`}
              </Pending>
            </Row>
            <Row term="Try it">{product.suggestedUses.join(" · ")}</Row>
            <Row term="Price">
              <Pending value={variant.price} fallback="Pricing coming soon">
                {(price) => formatMoney(price)}
              </Pending>
            </Row>
            <Row term="Availability">{availabilityLabel[product.availability]}</Row>
          </dl>

          <div className="mt-10">
            <ButtonLink href={`/products/${product.slug}`} arrow>
              View product details
            </ButtonLink>
          </div>
        </div>
      </Container>
    </section>
  );
}
