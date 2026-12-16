import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewProductForm } from "@/components/admin/NewProductForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { readProducts } from "@/lib/db/product-store";

export const metadata: Metadata = { title: "New product" };

export default function NewProductPage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="New product" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewProduct />
        </Suspense>
      </Container>
    </>
  );
}

async function NewProduct() {
  await requireAdmin();
  const products = readProducts(getAdminDatabase()).map((p) => ({ value: p.slug, label: p.name }));
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin" className="underline decoration-gold underline-offset-4 hover:text-gold">
          All products
        </Link>
      </p>
      <NewProductForm products={products} />
    </div>
  );
}
