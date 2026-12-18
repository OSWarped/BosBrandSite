import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderForm } from "@/components/admin/orders/OrderForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { orderableItems, whereOptions } from "@/lib/admin/order-editor";
import { todayInTexas } from "@/lib/content";
import { readProducts } from "@/lib/db/product-store";

export const metadata: Metadata = { title: "New order" };

export default function NewOrderPage() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="New order" />
      <Container className="max-w-3xl py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewOrder />
        </Suspense>
      </Container>
    </>
  );
}

async function NewOrder() {
  await requireAdmin();
  const db = getAdminDatabase();
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin/orders" className="underline decoration-gold underline-offset-4 hover:text-gold">
          Back to orders
        </Link>
      </p>
      <OrderForm items={orderableItems(readProducts(db))} places={whereOptions(db)} initial={{ dueDate: todayInTexas(), paid: "no", stage: "to-make" }} />
    </div>
  );
}
