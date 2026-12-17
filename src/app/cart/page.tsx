import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BagView } from "@/components/commerce/BagView";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { fulfillmentOptions } from "@/lib/commerce/fulfillment";
import { getCatalog, getFulfillment } from "@/lib/content";

export const metadata: Metadata = { title: "Your Bag", robots: { index: false } };

/** The shopping bag. Returns 404 until commerce is on (which itself requires REGULATORY_CONFIRMED). */
export default async function CartPage() {
  if (!features.commerce) notFound();
  return (
    <>
      <PageHeader eyebrow="Shopping" title="Your bag" />
      <Container className="py-16 lg:py-20">
        <Suspense fallback={<p className="text-cream/75">Loading your bag…</p>}>
          <Bag />
        </Suspense>
      </Container>
    </>
  );
}

/** Rendered per request: which delivery and pickup dates are still open depends on the time. */
async function Bag() {
  await connection();
  return (
    <BagView
      catalog={await getCatalog()}
      checkout={{
        options: fulfillmentOptions(features, await getFulfillment()),
        testMode: getEnv().stripeMode === "test",
        cottage: features.regulatoryMode === "cottage",
        discountCodes: features.discountCodes,
      }}
    />
  );
}
