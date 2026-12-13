import Link from "next/link";
import { Media } from "@/components/ui/Media";
import type { ImageAsset } from "@/content/schema";

export type RecipeSummary = {
  slug: string;
  title: string;
  description: string;
  categories: string[];
  featuredImage: ImageAsset;
  /** False while quantities/steps are awaiting approval. */
  complete: boolean;
};

/** Editorial recipe tile: image, categories, title. No card chrome. Safe in client components. */
export function RecipeCard({ recipe, headingLevel: H = "h3" }: { recipe: RecipeSummary; headingLevel?: "h2" | "h3" }) {
  return (
    <article className="group relative">
      <Media
        asset={recipe.featuredImage}
        sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
        className="overflow-hidden transition-transform duration-500 group-hover:-translate-y-1"
      />
      <p className="label-caps mt-6 text-[0.75rem] text-red">{recipe.categories.join(" · ")}</p>
      <H className="mt-2 font-serif text-title">
        <Link
          href={`/recipes/${recipe.slug}`}
          className="after:absolute after:inset-0 group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4"
        >
          {recipe.title}
        </Link>
      </H>
      <p className="mt-3 text-ink-muted">{recipe.description}</p>
      {!recipe.complete && <p className="mt-3 text-sm text-ink-muted italic">Full recipe coming soon</p>}
    </article>
  );
}
