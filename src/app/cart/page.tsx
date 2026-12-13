import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { features } from "@/config/features";

export const metadata: Metadata = { title: "Your Bag", robots: { index: false } };

/**
 * Phase 2 placeholder. Returns 404 until commerce is enabled (which itself
 * requires REGULATORY_CONFIRMED). The Stripe Checkout integration replaces this.
 */
export default function CartPage() {
  if (!features.commerce) notFound();
  return (
    <>
      <PageHeader eyebrow="Shopping" title="Your bag" />
      <Container className="max-w-3xl py-16">
        <EmptyState title="Online ordering is being set up">Check back soon.</EmptyState>
      </Container>
    </>
  );
}
