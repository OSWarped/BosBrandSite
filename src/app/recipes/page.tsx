import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { RecipeBrowser } from "@/components/recipes/RecipeBrowser";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getRecipeCategories, getRecipes, toRecipeSummary } from "@/lib/content";

export const metadata: Metadata = pageMetadata({
  title: "Recipes",
  description:
    "Nut butter smoothie recipes, yogurt bowls and more ways to enjoy Bo’s The Original Mixed Nut Butter.",
  path: "/recipes",
});

export default async function RecipesPage() {
  const recipes = (await getRecipes()).map(toRecipeSummary);

  return (
    <>
      <PageHeader
        eyebrow="Recipes"
        title="Ways to enjoy The Original."
        lede="Smoothies, bowls and simple ideas, with more recipes on the way."
      />
      <Container className="py-16 lg:py-24">
        {recipes.length === 0 ? (
          <EmptyState title="Recipes coming soon">We’re testing recipes in our kitchen now.</EmptyState>
        ) : (
          <RecipeBrowser recipes={recipes} categories={await getRecipeCategories()} />
        )}
      </Container>
    </>
  );
}
