import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { AddToBag } from "@/components/commerce/AddToBag";
import { LabelInformation } from "@/components/products/LabelInformation";
import { ProductFacts } from "@/components/products/ProductFacts";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { Media } from "@/components/ui/Media";
import { Breadcrumbs } from "@/components/ui/PageHeader";
import { Pending } from "@/components/ui/Pending";
import { ButtonLink, Container, Eyebrow, SectionHeading } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { getCatalog, getFeaturedIngredients, getProduct, getProducts, getRecipesForProduct, toRecipeSummary } from "@/lib/content";
import { pageMetadata, seoContext } from "@/lib/seo";
import { COTTAGE_FOOD_NOTICE } from "@/lib/regulatory";
import { breadcrumbLd, productLd } from "@/lib/structured-data";

export async function generateStaticParams() {
  return (await getProducts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return {};
  return pageMetadata({
    title: product.seo.title ?? `${product.name} ${product.category}`,
    description: product.seo.description ?? product.shortDescription,
    path: `/products/${product.slug}`,
    image: "route",
  });
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();

  const ingredients = getFeaturedIngredients(product);
  const recipes = getRecipesForProduct(product).map(toRecipeSummary);
  // Present only when commerce is on, the product sells online and its price is confirmed.
  const forSale = (await getCatalog()).find((item) => item.productSlug === product.slug);
  const ctx = seoContext();
  const cottage = features.regulatoryMode === "cottage";

  return (
    <>
      <JsonLd
        nodes={[
          productLd(product, ctx, { commerceEnabled: features.commerce }),
          breadcrumbLd(
            [
              { name: "Our Products", path: "/products" },
              { name: product.name, path: `/products/${product.slug}` },
            ],
            ctx,
          ),
        ]}
      />
      <section className="bg-cream">
        <Container className="pt-10 pb-20 lg:pb-28">
          <Breadcrumbs items={[{ label: "Our Products", href: "/products" }, { label: product.name }]} />

          <div className="mt-10 grid gap-14 lg:grid-cols-12 lg:gap-16">
            <div className="lg:col-span-5">
              <div className="relative border border-gold/50 bg-paper p-10 sm:p-14 lg:sticky lg:top-32">
                <span aria-hidden="true" className="absolute inset-2 border border-gold/30" />
                <Media
                  asset={product.images[0]}
                  sizes="(min-width: 1024px) 34vw, 85vw"
                  preload
                  className="relative mx-auto max-w-sm animate-fade"
                />
              </div>
            </div>

            <div className="lg:col-span-7">
              <Eyebrow>{product.category}</Eyebrow>
              <h1 className="mt-5 animate-rise font-display text-display">{product.name}</h1>
              <p className="mt-3 font-serif text-title text-ink-muted italic">
                {product.category} · {product.variants[0].sizeLabel}
              </p>

              <div className="mt-8 space-y-4 text-lede text-ink-muted">
                {product.description.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>

              <div className="mt-10">
                <ProductFacts product={product} ingredients={ingredients} />
              </div>

              {forSale ? (
                <div className="mt-10 space-y-6">
                  <AddToBag item={forSale} />
                  {cottage && (
                    <p role="note" className="border-l-2 border-gold bg-paper px-5 py-4 text-sm text-ink-muted">
                      {COTTAGE_FOOD_NOTICE}{" "}
                      <Link href="/delivery" className="underline decoration-gold underline-offset-4 hover:text-red">
                        Delivery and pickup details
                      </Link>
                    </p>
                  )}
                  <ButtonLink href="/contact" variant="secondary">
                    Ask a question
                  </ButtonLink>
                </div>
              ) : (
                <div className="mt-10 flex flex-wrap gap-4">
                  <ButtonLink href="/find-us" arrow>
                    Find Us Locally
                  </ButtonLink>
                  <ButtonLink href="/contact" variant="secondary">
                    Ask a question
                  </ButtonLink>
                </div>
              )}

              <div className="mt-16">
                <LabelInformation product={product} cottage={cottage} />
              </div>

              <section aria-labelledby="nutrition-title" className="mt-16">
                <h2 id="nutrition-title" className="font-serif text-title">
                  Nutrition Facts
                </h2>
                <div className="mt-4 text-ink-muted">
                  <Pending value={product.nutrition} fallback={<p>Nutrition information coming soon. Please refer to the jar label.</p>}>
                    {(n) => (
                      <table className="w-full max-w-md border-y-4 border-navy text-left text-sm text-navy">
                        <caption className="sr-only">Nutrition Facts for {product.name}</caption>
                        <tbody>
                          <tr className="border-b border-navy/30">
                            <th scope="row" className="py-2">Serving size</th>
                            <td className="py-2 text-right">{n.servingSize}</td>
                          </tr>
                          <tr className="border-b-2 border-navy">
                            <th scope="row" className="py-2">Servings per container</th>
                            <td className="py-2 text-right">{n.servingsPerContainer}</td>
                          </tr>
                          {n.rows.map((row) => (
                            <tr key={row.label} className="border-b border-navy/20">
                              <th scope="row" className="py-1.5 font-normal">{row.label}</th>
                              <td className="py-1.5 text-right">
                                {row.amount}
                                {row.dailyValue && <span className="ml-3 font-semibold">{row.dailyValue}</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Pending>
                </div>
              </section>

              <p className="mt-12 text-sm text-ink-muted">
                Bought a jar? We’d love to hear how you liked it.{" "}
                <Link
                  href={`/feedback?product=${product.slug}`}
                  className="underline decoration-gold underline-offset-4 hover:text-red"
                >
                  Share private feedback
                </Link>
              </p>
            </div>
          </div>
        </Container>
      </section>

      {recipes.length > 0 && (
        <section aria-labelledby="related-recipes" className="bg-paper py-20 lg:py-28">
          <Container>
            <SectionHeading id="related-recipes" eyebrow="Recipes" title={`Made with ${product.name}`} />
            <div className="mt-14 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
              {recipes.map((recipe) => (
                <RecipeCard key={recipe.slug} recipe={recipe} />
              ))}
            </div>
          </Container>
        </section>
      )}
    </>
  );
}
