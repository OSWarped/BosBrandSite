import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StockForm } from "@/components/admin/stock/StockForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { KIND_LABELS, STOCK_FORMS, type StockForm as Form, stockItems } from "@/lib/admin/stock-editor";
import { todayInTexas } from "@/lib/content";
import { readMarkets } from "@/lib/db/market-store";
import { readProducts } from "@/lib/db/product-store";
import { jarsOnHand } from "@/lib/db/stock-store";

export const metadata: Metadata = { title: "Record stock" };

export default function NewStockPage({ searchParams }: PageProps<"/admin/stock/new">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Record stock" />
      <Container className="max-w-3xl py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <NewStock searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const INTRO: Record<Form, string> = {
  batch: "Jars made. They’re added to the jars on hand.",
  market: "Jars sold at a market or elsewhere without an order. Orders take their own jars.",
  "write-off": "Jars given away (samples, gifts) or damaged.",
  count: "Count what’s on the shelf. The jars recorded are corrected to match.",
};

async function NewStock({ searchParams }: { searchParams: PageProps<"/admin/stock/new">["searchParams"] }) {
  await requireAdmin();
  const { form } = await searchParams;
  if (typeof form !== "string" || !(STOCK_FORMS as readonly string[]).includes(form)) notFound();
  const kind = form as Form;
  const db = getAdminDatabase();
  const items = stockItems(db, readProducts(db));
  const markets = readMarkets(db).map((m) => ({ value: m.id, label: m.status === "draft" ? `${m.name} (hidden)` : m.name }));
  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin/stock" className="underline decoration-gold underline-offset-4 hover:text-gold">
          Back to stock
        </Link>
      </p>
      <h2 className="font-display text-headline">{kind === "count" ? "Count the jars" : KIND_LABELS[kind]}</h2>
      <p className="text-cream/75">{INTRO[kind]}</p>
      <StockForm
        key={kind}
        form={kind}
        items={items}
        markets={markets}
        recorded={Object.fromEntries(jarsOnHand(db))}
        today={todayInTexas()}
      />
    </div>
  );
}
