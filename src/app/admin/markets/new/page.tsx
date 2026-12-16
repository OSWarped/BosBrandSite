import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MarketForm } from "@/components/admin/markets/MarketForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "New market" };

export default function NewMarketPage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="New market" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewMarket />
        </Suspense>
      </Container>
    </>
  );
}

async function NewMarket() {
  await requireAdmin();
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin/markets" className="underline decoration-gold underline-offset-4 hover:text-gold">
          All markets
        </Link>
      </p>
      <p className="max-w-2xl text-cream/75">
        Add the market’s details exactly as the market publishes them. You’ll add its dates next.
      </p>
      <MarketForm initial={{ state: "TX", status: "published" }} />
    </div>
  );
}
