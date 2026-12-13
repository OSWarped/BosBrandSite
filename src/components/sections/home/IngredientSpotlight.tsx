import { Media } from "@/components/ui/Media";
import { Container, SectionHeading } from "@/components/ui/primitives";
import { Pending } from "@/components/ui/Pending";
import { home } from "@/content/home";
import type { Ingredient, Product } from "@/content/schema";
import { listToSentence } from "@/lib/format";

export function IngredientSpotlight({ product, ingredients }: { product: Product; ingredients: Ingredient[] }) {
  const copy = home.ingredients;

  return (
    <section aria-labelledby="ingredients-title" className="bg-navy py-24 text-cream lg:py-32">
      <Container>
        <SectionHeading
          id="ingredients-title"
          tone="dark"
          align="center"
          eyebrow={copy.eyebrow}
          title={copy.title}
          lede={copy.lede}
        />

        <ul className="mt-16 grid grid-cols-2 gap-x-6 gap-y-12 lg:grid-cols-4 lg:gap-x-10">
          {ingredients.map((ingredient, i) => (
            <li key={ingredient.id} data-reveal className="text-center" style={{ animationDelay: `${i * 60}ms` }}>
              <Media asset={ingredient.image} sizes="(min-width: 1024px) 22vw, 45vw" />
              <h3 className="mt-6 font-serif text-2xl text-cream">{ingredient.name}</h3>
              {ingredient.description && <p className="mt-2 text-cream/75">{ingredient.description}</p>}
            </li>
          ))}
        </ul>

        {/* The featured four are a highlight, not the complete ingredient statement. */}
        <div className="mx-auto mt-16 max-w-2xl border-t border-gold/40 pt-8 text-center text-cream/80">
          <Pending value={product.ingredients} fallback={<p>{copy.completeListPending}</p>}>
            {(all) => (
              <p>
                <span className="label-caps mr-2 text-gold">Complete ingredients</span>
                {listToSentence(all)}.
              </p>
            )}
          </Pending>
        </div>
      </Container>
    </section>
  );
}
