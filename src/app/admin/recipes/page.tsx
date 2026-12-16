import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { missingForComplete } from "@/lib/admin/recipe-editor";
import { readRecipes } from "@/lib/db/recipe-store";

export const metadata: Metadata = { title: "Recipes" };

export default function RecipesAdminPage({ searchParams }: PageProps<"/admin/recipes">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Recipes" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <RecipeList searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const link = "underline decoration-gold underline-offset-4 hover:text-gold";

async function RecipeList({ searchParams }: { searchParams: PageProps<"/admin/recipes">["searchParams"] }) {
  await requireAdmin();
  const { deleted } = await searchParams;
  const recipes = readRecipes(getAdminDatabase());
  const fromFiles = getEnv().PRODUCT_SOURCE !== "database";
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin" className={link}>
          Products
        </Link>
      </p>
      {typeof deleted === "string" && (
        <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
          Deleted {deleted.slice(0, 80)}. Its history is kept.
        </p>
      )}
      {fromFiles && (
        <p role="note" className="border-l-2 border-gold bg-navy-soft px-5 py-4 text-sm text-cream/75">
          The public site reads recipes from <code>src/content/recipes.ts</code> (PRODUCT_SOURCE=files). This list shows the
          database.
        </p>
      )}
      <p className="text-cream/75">Changes appear on the site as soon as they’re saved.</p>
      <p>
        <Link href="/admin/recipes/new" className={buttonClass("primary")}>
          New recipe
        </Link>
      </p>
      {recipes.length === 0 ? (
        <p className="text-cream/75">No recipes yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <caption className="sr-only">Recipes</caption>
            <thead>
              <tr className="border-b border-cream/20">
                <th scope="col" className="py-3 pr-4">Recipe</th>
                <th scope="col" className="py-3 pr-4">On the site</th>
                <th scope="col" className="py-3">Still needed</th>
              </tr>
            </thead>
            <tbody>
              {recipes.map((r) => {
                const missing = missingForComplete(r);
                return (
                  <tr key={r.slug} className="border-b border-cream/10 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-cream">
                      <Link href={`/admin/recipes/${r.slug}`} className={link}>
                        {r.title}
                      </Link>
                      <span className="block font-mono text-xs font-normal text-cream/75">{r.slug}</span>
                    </th>
                    <td className="py-3 pr-4">{r.status === "published" ? "Shown" : "Hidden"}</td>
                    <td className="py-3">
                      {missing.length ? missing.join(", ") : "Nothing: complete"}
                      {r.featuredImage.kind !== "image" && <span className="block text-cream/75">No photo yet</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
