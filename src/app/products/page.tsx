import { newsletterConnected } from "@/components/forms/NewsletterSignup";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { Media } from "@/components/ui/Media";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { Container, TextLink } from "@/components/ui/primitives";
import { getProducts } from "@/lib/content";
import { availabilityLabel } from "@/lib/format";

export const metadata: Metadata = pageMetadata({
  title: "Our Products",
  description:
    "Nut butter from Bo’s in Fulshear, Texas, starting with The Original: a simple recipe made to bring back a favorite flavor.",
  path: "/products",
});

export default async function ProductsPage() {
  const products = await getProducts();

  return (
    <>
      <PageHeader
        eyebrow="Our products"
        title="The flavor we couldn’t live without."
        lede="Made to bring back a favorite. Best in a smoothie, and pretty great on everything else."
      />

      <Container className="py-20 lg:py-28">
        {products.length === 0 ? (
          <EmptyState title="Products coming soon">
            Check back soon to see what we’re making.
          </EmptyState>
        ) : (
          <ul className="grid gap-16 md:grid-cols-2 lg:gap-20">
            {products.map((product) => (
              <li key={product.slug} className="group relative">
                <div className="relative border border-gold/50 bg-navy-soft p-10 transition-colors duration-500 group-hover:bg-navy-raised sm:p-14">
                  <span
                    aria-hidden="true"
                    className="absolute inset-2 border border-gold/30"
                  />
                  <Media
                    asset={product.images[0]}
                    sizes="(min-width: 768px) 40vw, 85vw"
                    className="relative mx-auto max-w-xs transition-transform duration-500 group-hover:-translate-y-1"
                  />
                </div>
                <p className="label-caps mt-8 text-[0.75rem] text-gold">
                  {product.category}
                </p>
                <h2 className="mt-2 text-headline">
                  <Link
                    href={`/products/${product.slug}`}
                    className="after:absolute after:inset-0"
                  >
                    {product.name}
                  </Link>
                </h2>
                <p className="mt-2 font-serif text-cream/75 italic">
                  {product.variants.map((v) => v.sizeLabel).join(" · ")}
                </p>
                <p className="mt-5 max-w-lg text-cream/75">
                  {product.shortDescription}
                </p>
                <p className="mt-5 text-sm font-semibold">
                  {availabilityLabel[product.availability]}
                </p>
              </li>
            ))}
          </ul>
        )}

        <p className="mx-auto mt-24 max-w-2xl border-t border-cream/15 pt-10 text-center text-cream/75">
          We hope to introduce more flavors in the future.
          {newsletterConnected() && (
            <>
              {" "}
              <TextLink href="#newsletter">Join our email list</TextLink> to
              hear first.
            </>
          )}
        </p>
      </Container>
    </>
  );
}
