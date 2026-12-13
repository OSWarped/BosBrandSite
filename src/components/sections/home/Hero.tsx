import { Logo } from "@/components/brand/Logo";
import { Media } from "@/components/ui/Media";
import { ButtonLink, Container } from "@/components/ui/primitives";
import type { Product } from "@/content/schema";
import { home } from "@/content/home";

export function Hero({ product }: { product: Product }) {
  const { hero } = home;
  const size = product.variants[0]?.sizeLabel;

  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden bg-cream">
      <Container className="grid items-center gap-10 pt-8 pb-20 sm:pt-14 lg:grid-cols-12 lg:gap-8 lg:pt-20 lg:pb-28">
        <div className="lg:col-span-6 xl:col-span-6">
          <p className="label-caps flex animate-rise items-center gap-3 text-red">
            <span aria-hidden="true" className="h-px w-8 bg-current" />
            {hero.eyebrow}
          </p>
          <h1
            id="hero-title"
            className="mt-7 animate-rise font-display text-display text-navy [animation-delay:80ms]"
          >
            {hero.headline.first}
            <span className="block font-serif italic">{hero.headline.second}</span>
          </h1>
          <p className="mt-8 max-w-xl animate-rise text-lede text-ink-muted [animation-delay:160ms]">
            {hero.supporting}
          </p>
          <div className="mt-10 flex animate-rise flex-wrap gap-4 [animation-delay:240ms]">
            <ButtonLink href={hero.primaryCta.href} arrow>
              {hero.primaryCta.label}
            </ButtonLink>
            <ButtonLink href={hero.secondaryCta.href} variant="secondary">
              {hero.secondaryCta.label}
            </ButtonLink>
          </div>
        </div>

        <div className="relative order-first mx-auto w-full max-w-[17rem] animate-fade sm:max-w-sm lg:order-none lg:col-span-6 lg:max-w-none">
          {/* Backdrop: a soft disc with a hairline gold ring — vintage, not a gradient. */}
          <div aria-hidden="true" className="absolute inset-[6%] rounded-full bg-cream-deep" />
          <div aria-hidden="true" className="absolute inset-[2%] rounded-full border border-gold/50" />

          <Media
            asset={product.images[0]}
            sizes="(min-width: 1024px) 42vw, (min-width: 640px) 32rem, 90vw"
            preload
            className="relative mx-auto w-[78%] drop-shadow-[0_30px_30px_rgb(7_22_40/0.18)]"
          />

          <Logo
            variant="badge"
            alt=""
            className="absolute bottom-[6%] left-0 w-24 -rotate-6 sm:w-32 lg:-left-2"
          />

          {size && (
            <p className="relative mt-4 hidden text-center text-sm tracking-wide text-navy/70 lg:block">
              {product.name} · Net Wt. {size}
            </p>
          )}
        </div>
      </Container>
    </section>
  );
}
