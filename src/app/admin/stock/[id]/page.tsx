import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RemoveStock } from "@/components/admin/stock/StockForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { KIND_LABELS, signed } from "@/lib/admin/stock-editor";
import { readSalesEntry } from "@/lib/db/sales-store";
import { readStockEntry, stockHistory } from "@/lib/db/stock-store";
import { formatEventDate } from "@/lib/format";
import { formatCents } from "@/lib/commerce/catalog";

export const metadata: Metadata = { title: "Stock entry" };

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function StockEntryPage({ params }: PageProps<"/admin/stock/[id]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Stock entry" />
      <Container className="max-w-3xl py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Entry params={params} />
        </Suspense>
      </Container>
    </>
  );
}

async function Entry({ params }: { params: PageProps<"/admin/stock/[id]">["params"] }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[a-f0-9]{16}$/.test(id)) notFound();
  const db = getAdminDatabase();
  const e = readStockEntry(db, id);
  if (!e) notFound();
  const sale = e.salesEntryId ? readSalesEntry(db, e.salesEntryId) : null;
  const history = stockHistory(db, id);

  return (
    <div className="space-y-12">
      <p>
        <Link href="/admin/stock" className={link}>
          Back to stock
        </Link>
      </p>
      <section aria-labelledby="entry-title" className="space-y-4">
        <h2 id="entry-title" className="font-display text-headline">
          {KIND_LABELS[e.kind]}
        </h2>
        <p className="font-semibold text-cream">{formatEventDate(e.date, { year: true })}</p>
        <ul>
          {e.lines.map((l) => (
            <li key={l.sku}>
              {e.kind === "count" ? `${l.counted} counted (${signed(l.quantity)} from what was recorded)` : `${signed(l.quantity)} jars`} {l.name}
            </li>
          ))}
        </ul>
        {e.place && <p>Where: {e.place.label}</p>}
        {e.recipeVersion && <p>Recipe version: {e.recipeVersion}</p>}
        {e.note && <p className="text-cream/90">{e.note}</p>}
        {sale && <p>Added to the sales log: {formatCents(sale.amountCents)}.</p>}
      </section>

      <section aria-labelledby="remove-title" className="space-y-4">
        <h2 id="remove-title" className="font-serif text-title">
          Remove
        </h2>
        <p className="text-cream/75">A mistake? Remove it, then record it again.</p>
        <RemoveStock entryId={e.id} logged={sale !== null} />
      </section>

      <section aria-labelledby="history-title" className="space-y-4">
        <h2 id="history-title" className="font-serif text-title">
          History
        </h2>
        <ol className="space-y-3 text-sm">
          {history.map((r) => (
            <li key={r.id} className="border-l-2 border-cream/20 pl-4">
              <p>{r.reason}</p>
              <p className="text-cream/75">
                {when(r.changedAt)}, {r.changedBy.replace(/^admin:/, "")}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
