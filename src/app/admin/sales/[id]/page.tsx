import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RemoveSale, SaleForm } from "@/components/admin/sales/SaleForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { entryToValues } from "@/lib/admin/sales-editor";
import { formatCents } from "@/lib/commerce/catalog";
import { todayInTexas } from "@/lib/content";
import { readMarkets } from "@/lib/db/market-store";
import { readSalesEntry, salesHistory } from "@/lib/db/sales-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Edit sale" };

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function EditSalePage({ params }: PageProps<"/admin/sales/[id]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit sale" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({ params }: { params: PageProps<"/admin/sales/[id]">["params"] }) {
  await requireAdmin();
  const { id } = await params;
  const db = getAdminDatabase();
  const entry = readSalesEntry(db, id);
  if (!entry) notFound();
  const markets = readMarkets(db).map((m) => ({ value: m.id, label: m.status === "draft" ? `${m.name} (hidden)` : m.name }));
  // A market deleted since keeps its name here, so the entry still reads right.
  if (entry.marketId && !markets.some((m) => m.value === entry.marketId)) markets.push({ value: entry.marketId, label: entry.place });
  const history = salesHistory(db, { entryId: id });

  return (
    <div className="max-w-2xl space-y-10">
      <p>
        <Link href={`/admin/sales?year=${entry.date.slice(0, 4)}`} className="underline decoration-gold underline-offset-4 hover:text-gold">
          Back to sales
        </Link>
      </p>
      <h2 className="font-display text-headline">
        {entry.place}, {formatEventDate(entry.date, { year: true })}
      </h2>
      <SaleForm entryId={id} markets={markets} initial={entryToValues(entry)} today={todayInTexas()} />
      <section aria-labelledby="history-title" className="space-y-4">
        <h2 id="history-title" className="font-serif text-title">
          History
        </h2>
        <ol className="space-y-3 text-sm">
          {history.map((r) => (
            <li key={r.id} className="border-l-2 border-cream/20 pl-4">
              <p>
                {r.reason} {r.entry && `${r.entry.place}, ${r.entry.date}, ${formatCents(r.entry.amountCents)}`}
              </p>
              <p className="text-cream/75">
                {when(r.changedAt)}, {r.changedBy.replace(/^admin:/, "")}
              </p>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="remove-title" className="space-y-4 border border-cream/30 p-6">
        <h2 id="remove-title" className="font-serif text-title">
          Remove
        </h2>
        <RemoveSale entryId={id} />
      </section>
    </div>
  );
}
