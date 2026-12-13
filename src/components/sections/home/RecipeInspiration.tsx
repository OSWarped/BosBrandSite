import { RecipeCard } from "@/components/recipes/RecipeCard";
import { Container, SectionHeading, TextLink } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { Recipe } from "@/content/schema";

export function RecipeInspiration({ recipes }: { recipes: Recipe[] }) {
  const copy = home.recipes;
  if (recipes.length === 0) return null;

  return (
    <section aria-labelledby="recipes-title" className="bg-cream py-24 lg:py-32">
      <Container>
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading id="recipes-title" eyebrow={copy.eyebrow} title={copy.title} lede={copy.lede} />
          <TextLink href={copy.cta.href} className="shrink-0 text-lg">
            {copy.cta.label}
          </TextLink>
        </div>

        <div className="mt-16 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
          {recipes.slice(0, 3).map((recipe) => (
            <div key={recipe.slug} data-reveal>
              <RecipeCard recipe={recipe} />
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
