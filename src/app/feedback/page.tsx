import type { Metadata } from "next";
import { Suspense } from "react";
import { FeedbackForm } from "@/components/forms/FeedbackForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getProducts } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Share Feedback",
  description: "Tell the Bo’s family privately what you thought of your jar.",
  path: "/feedback",
  noindex: true,
});

/**
 * Private customer feedback (linked from product pages and the jar's QR
 * code). The form prerenders; a ?product= preselection streams in.
 */
export default async function FeedbackPage({ searchParams }: PageProps<"/feedback">) {
  const connected = getEnv().CONTACT_EMAIL_PROVIDER !== "none";
  const products = (await getProducts()).map((p) => ({ value: p.slug, label: `${p.name} ${p.category}` }));

  return (
    <>
      <PageHeader
        eyebrow="Feedback"
        title="How was your jar?"
        lede="Tell us what you loved, what you’d change, or anything that wasn’t right. It comes straight to our family."
      />
      <Container className="max-w-3xl py-16 lg:py-24">
        <Suspense fallback={<FeedbackForm connected={connected} products={products} />}>
          <Preselected searchParams={searchParams} connected={connected} products={products} />
        </Suspense>
      </Container>
    </>
  );
}

async function Preselected({
  searchParams,
  ...props
}: { searchParams: PageProps<"/feedback">["searchParams"] } & Omit<Parameters<typeof FeedbackForm>[0], "initialProduct">) {
  const { product } = await searchParams;
  return <FeedbackForm {...props} initialProduct={typeof product === "string" ? product : undefined} />;
}
