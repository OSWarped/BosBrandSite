import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlaceForm } from "@/components/admin/delivery/PlaceForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { readMarkets } from "@/lib/db/market-store";

export const metadata: Metadata = { title: "New pickup place" };

export default function NewPlacePage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="New pickup place" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewPlace />
        </Suspense>
      </Container>
    </>
  );
}

async function NewPlace() {
  await requireAdmin();
  const markets = readMarkets(getAdminDatabase()).map((m) => ({ value: m.id, label: m.name }));
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin/delivery" className="underline decoration-gold underline-offset-4 hover:text-gold">
          Delivery and pickup
        </Link>
      </p>
      <p className="max-w-2xl text-cream/75">
        A public place where you hand over orders, such as your market booth. You’ll add its pickup dates next.
      </p>
      <PlaceForm initial={{ state: "TX", status: "published" }} markets={markets} />
    </div>
  );
}
