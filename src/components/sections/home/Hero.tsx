import Link from "next/link";
import { Media } from "@/components/ui/Media";
import { Pending } from "@/components/ui/Pending";
import { ButtonLink, Container, TextLink } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { Product } from "@/content/schema";
import { formatMoney } from "@/lib/format";

/**
 * The tagline and the jar. With a single product this is also the product
 * showcase: the caption names it, with its size and (once confirmed) price.
 */
export function Hero({ product }: { product: Product }) {
  const { hero } = home;
  const variant = product.variants[0];

  return (
    <section aria-labelledby="hero-title" className="overflow-hidden bg-navy text-cream">
      <Container className="grid items-center gap-x-12 gap-y-8 pt-8 pb-14 sm:pt-12 lg:grid-cols-12 lg:grid-rows-[auto_auto] lg:pt-12 lg:pb-16">
        <h1
          id="hero-title"
          className="animate-rise text-center font-display text-display text-cream lg:col-span-6 lg:text-left lg:row-start-1 lg:self-end"
        >
          {hero.headline.first}
          <span className="block font-serif italic">
            {hero.headline.second}
          </span>
        </h1>

        <figure className="relative mx-auto w-full max-w-[15rem] animate-fade sm:max-w-xs lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 lg:max-w-md">
          <div
            aria-hidden="true"
            className="absolute inset-x-[4%] top-[8%] aspect-square rounded-full bg-navy-soft"
          />
          <Media
            asset={product.images[0]}
            sizes="(min-width: 1024px) 28rem, (min-width: 640px) 20rem, 15rem"
            preload
            className="relative mx-auto w-[86%] drop-shadow-[0_28px_32px_rgb(0_0_0/0.45)]"
          />
          <figcaption className="relative mt-5 text-center">
            <Link
              href={`/products/${product.slug}`}
              className="font-serif text-title text-cream hover:text-gold"
            >
              {product.name}
            </Link>
            <span className="mt-1 block text-sm tracking-wide text-cream/70">
              {product.category}
              {variant && ` · ${variant.sizeLabel}`}
              {variant && (
                <Pending value={variant.price} fallback={null}>
                  {(price) => ` · ${formatMoney(price)}`}
                </Pending>
              )}
            </span>
          </figcaption>
        </figure>

        <div className="flex animate-rise flex-wrap items-center justify-center gap-x-8 gap-y-4 [animation-delay:120ms] lg:col-span-6 lg:row-start-2 lg:self-start lg:justify-start">
          <ButtonLink href={hero.primaryCta.href} arrow>
            {hero.primaryCta.label}
          </ButtonLink>
          <TextLink href={hero.secondaryCta.href} className="text-lg text-cream hover:text-gold">
            {hero.secondaryCta.label}
          </TextLink>
        </div>
      </Container>
    </section>
  );
}
