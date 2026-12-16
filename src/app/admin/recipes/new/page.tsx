import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewRecipeForm } from "@/components/admin/recipes/NewRecipeForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "New recipe" };

export default function NewRecipePage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="New recipe" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewRecipe />
        </Suspense>
      </Container>
    </>
  );
}

async function NewRecipe() {
  await requireAdmin();
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin/recipes" className="underline decoration-gold underline-offset-4 hover:text-gold">
          All recipes
        </Link>
      </p>
      <NewRecipeForm />
    </div>
  );
}
