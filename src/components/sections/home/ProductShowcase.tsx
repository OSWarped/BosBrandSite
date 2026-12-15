import Link from "next/link";
import { Media } from "@/components/ui/Media";
import { Pending } from "@/components/ui/Pending";
import { Container } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { Product } from "@/content/schema";
import { availabilityLabel, formatMoney } from "@/lib/format";

/**
 * “Find Your Favorite.” The products people can actually get, side by side.
 * The homepage shows it only once there's more than one; until then the
 * hero does the job.
 */
export function ProductShowcase({ products }: { products: Product[] }) {
  return (
    <section
      aria-labelledby="showcase-title"
      className="bg-navy py-16 text-cream lg:py-24"
    >
      <Container>
        <h2 id="showcase-title" className="text-headline text-cream">
          {home.showcase.title}
        </h2>
        <ul className="mt-12 grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => {
            const variant = product.variants[0];
            return (
              <li key={product.slug} className="group relative text-center">
                <Media
                  asset={product.images[0]}
                  sizes="(min-width: 1024px) 22vw, (min-width: 640px) 40vw, 80vw"
                  className="mx-auto max-w-[16rem] transition-transform duration-500 group-hover:-translate-y-1"
                />
                <h3 className="mt-6 font-serif text-title">
                  <Link
                    href={`/products/${product.slug}`}
                    className="after:absolute after:inset-0 group-hover:text-gold"
                  >
                    {product.name}
                  </Link>
                </h3>
                <p className="mt-1 text-sm tracking-wide text-cream/70">
                  {variant?.sizeLabel}
                  {variant && (
                    <Pending value={variant.price} fallback={null}>
                      {(price) => ` · ${formatMoney(price)}`}
                    </Pending>
                  )}
                </p>
                <p className="mt-2 text-sm font-semibold text-cream">
                  {availabilityLabel[product.availability]}
                </p>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
