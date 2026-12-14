import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BagView } from "@/components/commerce/BagView";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { fulfillmentOptions } from "@/lib/commerce/fulfillment";
import { getCatalog, getFulfillmentSettings } from "@/lib/content";

export const metadata: Metadata = { title: "Your Bag", robots: { index: false } };

/** The shopping bag. Returns 404 until commerce is on (which itself requires REGULATORY_CONFIRMED). */
export default async function CartPage() {
  if (!features.commerce) notFound();
  return (
    <>
      <PageHeader eyebrow="Shopping" title="Your bag" />
      <Container className="py-16 lg:py-20">
        <BagView
          catalog={await getCatalog()}
          checkout={{
            options: fulfillmentOptions(features, getFulfillmentSettings()),
            testMode: getEnv().stripeMode === "test",
            cottage: features.regulatoryMode === "cottage",
            discountCodes: features.discountCodes,
          }}
        />
      </Container>
    </>
  );
}
