"use client";

import { useCallback, useDeferredValue, useId, useMemo, useState } from "react";
import { cx } from "@/components/ui/primitives";
import { RecipeCard, type RecipeSummary } from "./RecipeCard";

type SearchableRecipe = RecipeSummary & { ingredientNames: string[] };

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "");

export function filterRecipes(recipes: SearchableRecipe[], query: string, category: string | null) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return recipes.filter((r) => {
    if (category && !r.categories.includes(category)) return false;
    const haystack = normalize([r.title, r.description, ...r.categories, ...r.ingredientNames].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
}

/** Searchable, filterable recipe grid. Runs entirely in the browser; no dependencies. */
export function RecipeBrowser({ recipes, categories }: { recipes: SearchableRecipe[]; categories: string[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(() => filterRecipes(recipes, deferredQuery, category), [recipes, deferredQuery, category]);
  const searchId = useId();
  // Anything typed before the page finished loading is still in the box: filter by it.
  const pickUpEarlyInput = useCallback((input: HTMLInputElement | null) => {
    if (input?.value) setQuery(input.value);
  }, []);

  const chip = (active: boolean) =>
    cx(
      "rounded-xs border px-4 py-2 text-sm transition-colors",
      active ? "border-cream bg-navy-soft text-cream" : "border-cream/30 text-cream hover:border-cream",
    );

  return (
    <div>
      <div role="search" className="flex flex-col gap-6 border-b border-cream/15 pb-10 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full max-w-md">
          <label htmlFor={searchId} className="label-caps text-[0.75rem]">
            Search recipes
          </label>
          <input
            ref={pickUpEarlyInput}
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try “smoothie” or “blueberries”"
            className="mt-3 block w-full rounded-xs border border-cream/40 bg-navy-soft px-4 py-3 text-cream placeholder:text-cream/50 focus:border-cream"
          />
        </div>
        <fieldset>
          <legend className="label-caps text-[0.75rem]">Category</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={chip(category === null)}>
              All
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(category === c ? null : c)}
                className={chip(category === c)}
              >
                {c}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <p aria-live="polite" className="mt-8 text-sm text-cream/75">
        {results.length === recipes.length
          ? `${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}`
          : `${results.length} of ${recipes.length} recipes`}
      </p>

      {results.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-serif text-title">No recipes match that search.</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory(null);
            }}
            className="mt-4 underline underline-offset-4 hover:text-gold"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((recipe) => (
            <RecipeCard key={recipe.slug} recipe={recipe} headingLevel="h2" />
          ))}
        </div>
      )}
    </div>
  );
}
