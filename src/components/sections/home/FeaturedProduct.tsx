import { ProductFacts } from "@/components/products/ProductFacts";
import { Media } from "@/components/ui/Media";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { Ingredient, Product } from "@/content/schema";

export function FeaturedProduct({ product, ingredients }: { product: Product; ingredients: Ingredient[] }) {
  const variant = product.variants[0];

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

          <div className="mt-10 max-w-2xl">
            <ProductFacts product={product} ingredients={ingredients} />
          </div>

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
