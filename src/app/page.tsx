import { notFound } from "next/navigation";
import { NewsletterSection } from "@/components/forms/NewsletterSignup";
import { FarmersMarkets } from "@/components/sections/home/FarmersMarkets";
import { FeaturedProduct } from "@/components/sections/home/FeaturedProduct";
import { Hero } from "@/components/sections/home/Hero";
import { IngredientSpotlight } from "@/components/sections/home/IngredientSpotlight";
import { MeetBo } from "@/components/sections/home/MeetBo";
import { Philosophy } from "@/components/sections/home/Philosophy";
import { RecipeInspiration } from "@/components/sections/home/RecipeInspiration";
import { getFeaturedIngredients, getFeaturedProduct, getMedia, getRecipesForProduct, toRecipeSummary } from "@/lib/content";

export default function HomePage() {
  const product = getFeaturedProduct();
  if (!product) notFound();

  const ingredients = getFeaturedIngredients(product);
  const media = getMedia();

  return (
    <>
      <Hero product={product} />
      <IngredientSpotlight product={product} ingredients={ingredients} />
      <FeaturedProduct product={product} ingredients={ingredients} />
      <Philosophy />
      <MeetBo photo={media.boPortrait} />
      <RecipeInspiration recipes={getRecipesForProduct(product).map(toRecipeSummary)} />
      <FarmersMarkets boothImage={media.marketBooth} />
      <NewsletterSection />
    </>
  );
}
