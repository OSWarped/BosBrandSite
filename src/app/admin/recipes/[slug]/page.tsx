import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteRecipe } from "@/components/admin/recipes/DeleteRecipe";
import { RecipeForm } from "@/components/admin/recipes/RecipeForm";
import { RecipePhoto } from "@/components/admin/recipes/RecipePhoto";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { deleteProblem, missingForComplete, recipeToValues } from "@/lib/admin/recipe-editor";
import { readProducts } from "@/lib/db/product-store";
import { readRecipe, recipeHistory } from "@/lib/db/recipe-store";

export const metadata: Metadata = { title: "Edit recipe" };

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function EditRecipePage({ params, searchParams }: PageProps<"/admin/recipes/[slug]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit recipe" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/recipes/[slug]">["params"];
  searchParams: PageProps<"/admin/recipes/[slug]">["searchParams"];
}) {
  await requireAdmin();
  const { slug } = await params;
  const { created } = await searchParams;
  const db = getAdminDatabase();
  const recipe = readRecipe(db, slug);
  if (!recipe) notFound();
  const missing = missingForComplete(recipe);
  const products = readProducts(db).map((p) => ({ value: p.slug, label: p.status === "draft" ? `${p.name} (hidden)` : p.name }));
  const history = recipeHistory(db, slug);
  const cannotDelete = deleteProblem(db, slug);

  return (
    <div className="grid gap-14 lg:grid-cols-12">
      <div className="space-y-10 lg:col-span-8">
        <p>
          <Link href="/admin/recipes" className={link}>
            All recipes
          </Link>
        </p>
        <h2 className="font-display text-display">{recipe.title}</h2>
        {created === "1" && (
          <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
            Created. It’s hidden until you set it to Shown. Its web address is /recipes/{slug}.
          </p>
        )}
        <p className="text-sm">
          {recipe.status === "published" ? (
            <Link href={`/recipes/${slug}`} className={link}>
              View on the site
            </Link>
          ) : (
            <span className="text-cream/75">Hidden: not on the site.</span>
          )}
        </p>
        <RecipeForm slug={slug} initial={recipeToValues(recipe)} products={products} />
      </div>

      <aside className="space-y-10 lg:col-span-4">
        <section aria-labelledby="complete-title" className="space-y-3 border border-gold/50 bg-navy-soft p-6">
          <h2 id="complete-title" className="font-serif text-title">
            {missing.length ? "Not complete yet" : "Complete"}
          </h2>
          <p className="text-sm text-cream/75">
            {missing.length
              ? `Still needed: ${missing.join(", ")}. Until then the page says the full recipe is coming soon, and search engines aren’t given recipe details.`
              : "Every quantity and step is confirmed, so search engines can show it as a recipe."}
          </p>
        </section>

        <section aria-labelledby="photo-title" className="space-y-4">
          <h2 id="photo-title" className="font-serif text-title">
            Photo
          </h2>
          <RecipePhoto slug={slug} image={recipe.featuredImage} uploadsEnabled={Boolean(getEnv().UPLOADS_PATH)} />
        </section>

        <section aria-labelledby="history-title" className="space-y-4">
          <h2 id="history-title" className="font-serif text-title">
            History
          </h2>
          <ol className="space-y-3 text-sm">
            {history.map((r) => (
              <li key={r.id} className="border-l-2 border-cream/20 pl-4">
                <p>{r.reason}</p>
                <p className="text-cream/75">
                  {when(r.changedAt)}, {r.changedBy.replace(/^admin:/, "")}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {!cannotDelete && (
          <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
            <h2 id="delete-title" className="font-serif text-title">
              Delete
            </h2>
            <p className="text-sm text-cream/75">This recipe has never been on the site, so it can be deleted.</p>
            <DeleteRecipe slug={slug} title={recipe.title} />
          </section>
        )}
      </aside>
    </div>
  );
}
