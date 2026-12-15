import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Enjoy } from "@/components/sections/home/Enjoy";
import { Hero } from "@/components/sections/home/Hero";
import { ProductShowcase } from "@/components/sections/home/ProductShowcase";
import { Story } from "@/components/sections/home/Story";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  getFeaturedProduct,
  getMedia,
  getProducts,
  getSite,
} from "@/lib/content";
import { pageMetadata, seoContext } from "@/lib/seo";
import { organizationLd, websiteLd } from "@/lib/structured-data";

const homeTitle = "Bo’s | Short on Ingredients. Long on Flavor.";

export const metadata: Metadata = {
  ...pageMetadata({
    title: homeTitle,
    description:
      "Nut butter from Bo’s, a family business in Fulshear, Texas. Short on ingredients, long on flavor. Find us at local farmers markets.",
    path: "/",
    image: "route",
  }),
  title: { absolute: homeTitle },
};

/** Products a visitor can get, or has just missed. Never coming-soon or discontinued ones. */
const SHOWN = new Set(["farmers-markets", "online", "sold-out"]);

export default async function HomePage() {
  const product = await getFeaturedProduct();
  if (!product) notFound();
  const shown = (await getProducts()).filter((p) => SHOWN.has(p.availability));

  const site = getSite();
  const ctx = seoContext();

  return (
    <>
      <JsonLd nodes={[organizationLd(site, ctx), websiteLd(site, ctx)]} />
      <Hero product={product} />
      {shown.length > 1 && <ProductShowcase products={shown} />}
      <Enjoy />
      <Story photo={getMedia().bo} />
    </>
  );
}
