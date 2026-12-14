import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NewsletterSection } from "@/components/forms/NewsletterSignup";
import { FarmersMarkets } from "@/components/sections/home/FarmersMarkets";
import { FeaturedProduct } from "@/components/sections/home/FeaturedProduct";
import { Hero } from "@/components/sections/home/Hero";
import { IngredientSpotlight } from "@/components/sections/home/IngredientSpotlight";
import { MeetBo } from "@/components/sections/home/MeetBo";
import { Philosophy } from "@/components/sections/home/Philosophy";
import { RecipeInspiration } from "@/components/sections/home/RecipeInspiration";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  getFeaturedIngredients,
  getFeaturedProduct,
  getMedia,
  getRecipesForProduct,
  getSite,
  toRecipeSummary,
} from "@/lib/content";
import { pageMetadata, seoContext } from "@/lib/seo";
import { organizationLd, websiteLd } from "@/lib/structured-data";

const homeTitle = "Bo’s | Short on Ingredients. Long on Flavor.";

export const metadata: Metadata = {
  ...pageMetadata({
    title: homeTitle,
    description:
      "Bo’s makes The Original Mixed Nut Butter, a blend of almonds, cashews, macadamias and coconut, in Fulshear, Texas. Find us at local farmers markets.",
    path: "/",
    image: "route",
  }),
  title: { absolute: homeTitle },
};

export default async function HomePage() {
  const product = await getFeaturedProduct();
  if (!product) notFound();

  const ingredients = getFeaturedIngredients(product);
  const media = getMedia();

  const site = getSite();
  const ctx = seoContext();

  return (
    <>
      <JsonLd nodes={[organizationLd(site, ctx), websiteLd(site, ctx)]} />
      <Hero product={product} />
      <IngredientSpotlight product={product} ingredients={ingredients} />
      <FeaturedProduct product={product} ingredients={ingredients} />
      <Philosophy />
      <MeetBo photo={media.bo} />
      <RecipeInspiration recipes={getRecipesForProduct(product).map(toRecipeSummary)} />
      <FarmersMarkets boothImage={media.marketBooth} />
      <NewsletterSection />
    </>
  );
}
