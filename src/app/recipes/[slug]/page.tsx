import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { Media } from "@/components/ui/Media";
import { Breadcrumbs } from "@/components/ui/PageHeader";
import { Pending } from "@/components/ui/Pending";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { getProducts, getRecipe, getRecipes, isRecipeComplete } from "@/lib/content";
import { pageMetadata, seoContext } from "@/lib/seo";
import { breadcrumbLd, recipeLd } from "@/lib/structured-data";

export async function generateStaticParams() {
  return (await getRecipes()).map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: PageProps<"/recipes/[slug]">): Promise<Metadata> {
  const recipe = await getRecipe((await params).slug);
  if (!recipe) return {};
  return pageMetadata({
    title: recipe.title,
    description: recipe.description,
    path: `/recipes/${recipe.slug}`,
    ...(recipe.featuredImage.kind === "image" && {
      image: {
        url: recipe.featuredImage.src,
        width: recipe.featuredImage.width,
        height: recipe.featuredImage.height,
        alt: recipe.featuredImage.alt,
      },
    }),
  });
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-l border-gold/60 pl-4">
      <dt className="label-caps text-[0.75rem]">{label}</dt>
      <dd className="mt-1 font-serif text-lg">{children}</dd>
    </div>
  );
}

export default async function RecipePage({ params }: PageProps<"/recipes/[slug]">) {
  const recipe = await getRecipe((await params).slug);
  if (!recipe) notFound();

  const complete = isRecipeComplete(recipe);
  const published = await getProducts();
  const products = recipe.relatedProducts.map((slug) => published.find((p) => p.slug === slug)).filter((p) => p !== undefined);
  const ctx = seoContext();

  return (
    <article className="bg-navy">
      <JsonLd
        nodes={[
          recipeLd(recipe, ctx),
          breadcrumbLd(
            [
              { name: "Recipes", path: "/recipes" },
              { name: recipe.title, path: `/recipes/${recipe.slug}` },
            ],
            ctx,
          ),
        ]}
      />
      <Container className="pt-10 pb-20 lg:pb-28">
        <Breadcrumbs items={[{ label: "Recipes", href: "/recipes" }, { label: recipe.title }]} />

        <div className="mt-10 grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <Media asset={recipe.featuredImage} sizes="(min-width: 1024px) 38vw, 90vw" preload className="lg:sticky lg:top-32" />
          </div>

          <div className="lg:col-span-7">
            <Eyebrow>{recipe.categories.join(" · ")}</Eyebrow>
            <h1 className="mt-5 animate-rise font-display text-display">{recipe.title}</h1>
            <p className="mt-6 text-lede text-cream/75">{recipe.description}</p>

            <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-6">
              <Meta label="Prep time">
                <Pending value={recipe.prepTimeMinutes} fallback="To be confirmed">
                  {(m) => `${m} minutes`}
                </Pending>
              </Meta>
              <Meta label="Serves">
                <Pending value={recipe.servings} fallback="To be confirmed">
                  {(s) => s}
                </Pending>
              </Meta>
            </dl>

            {!complete && (
              <p role="note" className="mt-10 border-l-2 border-red bg-navy-soft px-5 py-4 text-cream/75">
                This recipe is still being finalized in our kitchen. Quantities and step-by-step instructions are
                coming soon.
              </p>
            )}

            <section aria-labelledby="ingredients" className="mt-14">
              <h2 id="ingredients" className="text-headline">
                Ingredients
              </h2>
              <Pending value={recipe.ingredients} fallback={<p className="mt-5 text-cream/75">Ingredient list coming soon.</p>}>
                {(lines) => (
                  <ul className="mt-6 divide-y divide-cream/15 border-y border-cream/15">
                    {lines.map((line) => (
                      <li key={line.name} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
                        <span>
                          {line.productSlug ? (
                            <Link href={`/products/${line.productSlug}`} className="underline decoration-gold/60 underline-offset-4 hover:text-gold">
                              {line.name}
                            </Link>
                          ) : (
                            line.name
                          )}
                        </span>
                        <Pending value={line.quantity} fallback={null}>
                          {(q) => <span className="text-cream/75">{q}</span>}
                        </Pending>
                      </li>
                    ))}
                  </ul>
                )}
              </Pending>
            </section>

            <section aria-labelledby="instructions" className="mt-14">
              <h2 id="instructions" className="text-headline">
                Instructions
              </h2>
              <Pending value={recipe.instructions} fallback={<p className="mt-5 text-cream/75">Step-by-step instructions coming soon.</p>}>
                {(steps) => (
                  <ol className="mt-6 space-y-6">
                    {steps.map((step, i) => (
                      <li key={step} className="grid grid-cols-[2.5rem_1fr] gap-4">
                        <span aria-hidden="true" className="font-display text-3xl text-gold">
                          {i + 1}
                        </span>
                        <p className="pt-1 text-lg">{step}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </Pending>
            </section>

            {products.length > 0 && (
              <aside aria-label="Made with" className="mt-16 flex flex-wrap items-center gap-6 border border-gold/50 bg-navy-soft p-6">
                <p className="font-serif text-xl">
                  Made with {products.map((p) => p.name).join(" & ")}
                </p>
                <ButtonLink href={`/products/${products[0].slug}`} variant="secondary" arrow>
                  View product
                </ButtonLink>
              </aside>
            )}
          </div>
        </div>
      </Container>
    </article>
  );
}
