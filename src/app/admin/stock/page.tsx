import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass, cx } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { KIND_LABELS, signed, stockItems, stockSummary } from "@/lib/admin/stock-editor";
import { readOrder } from "@/lib/db/order-store";
import { readProducts } from "@/lib/db/product-store";
import { readStockEntries, stockStarted } from "@/lib/db/stock-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Stock" };

export default function StockPage({ searchParams }: PageProps<"/admin/stock">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Stock" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Stock searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const note = "border-l-2 border-gold bg-navy-soft px-5 py-4";
const RECORDED: Record<string, string> = {
  batch: "Batch recorded.",
  market: "Sale recorded.",
  "write-off": "Recorded.",
  count: "Count recorded: the numbers now match the shelf.",
};

async function Stock({ searchParams }: { searchParams: PageProps<"/admin/stock">["searchParams"] }) {
  await requireAdmin();
  const { recorded, logged, removed } = await searchParams;
  const db = getAdminDatabase();
  const rows = stockSummary(db, stockItems(db, readProducts(db)));
  const started = stockStarted(db);
  const entries = readStockEntries(db, { limit: 30, includeOrders: true });
  const message =
    typeof recorded === "string" && RECORDED[recorded]
      ? `${RECORDED[recorded]}${logged === "1" ? " The total was added to the sales log." : ""}`
      : removed === "1"
        ? "Removed. Its history is kept."
        : null;

  return (
    <div className="space-y-12">
      <p className="flex flex-wrap gap-4 text-sm">
        <Link href="/admin" className={link}>
          Products
        </Link>
        <Link href="/admin/orders" className={link}>
          Orders
        </Link>
        <Link href="/admin/sales" className={link}>
          Sales
        </Link>
      </p>
      {message && (
        <p role="status" className={note}>
          {message}
        </p>
      )}
      {!started && (
        <p role="note" className={note}>
          <strong className="text-cream">Start with a count</strong> of the jars you have, then record each batch as it’s made. Until then
          these numbers only show what orders have taken.
        </p>
      )}

      <nav aria-label="Record" className="grid gap-3 sm:flex sm:flex-wrap">
        <Link href="/admin/stock/new?form=batch" className={buttonClass("primary")}>
          Batch made
        </Link>
        <Link href="/admin/stock/new?form=market" className={buttonClass("secondary")}>
          Sold without an order
        </Link>
        <Link href="/admin/stock/new?form=write-off" className={buttonClass("secondary")}>
          Given away or damaged
        </Link>
        <Link href="/admin/stock/new?form=count" className={buttonClass("secondary")}>
          Count the jars
        </Link>
      </nav>

      <section aria-labelledby="stock-title" className="space-y-4">
        <h2 id="stock-title" className="font-serif text-title">
          Jars
        </h2>
        <p className="text-sm text-cream/75">
          <strong className="text-cream">Set aside</strong> are made for orders not handed over yet. Handed-over orders take their jars
          automatically. These are warnings only: nothing stops an order.
        </p>
        {rows.length === 0 ? (
          <p className="text-cream/75">No products are on sale.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {rows.map((r) => {
              const low = r.available < 0 || r.makeMore > 0;
              return (
                <li key={r.sku} className={cx("space-y-3 border p-5", low ? "border-gold" : "border-cream/20")}>
                  <h3 className="font-semibold text-cream">{r.name}</h3>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <dt className="label-caps text-[0.7rem] text-cream/75">On hand</dt>
                      <dd className="font-display text-title tabular-nums">{r.onHand}</dd>
                    </div>
                    <div>
                      <dt className="label-caps text-[0.7rem] text-cream/75">Set aside</dt>
                      <dd className="font-display text-title tabular-nums">{r.setAside}</dd>
                    </div>
                    <div>
                      <dt className="label-caps text-[0.7rem] text-cream/75">Available</dt>
                      <dd className="font-display text-title tabular-nums">{r.available}</dd>
                    </div>
                  </dl>
                  {r.toMake > 0 && (
                    <p className="text-sm">
                      {r.toMake} on orders still to make.{" "}
                      {r.makeMore > 0 ? <strong className="text-gold">Make {r.makeMore} more.</strong> : "Enough available."}
                    </p>
                  )}
                  {r.available < 0 && (
                    <p className="text-sm font-semibold text-gold">More jars are out than recorded: count the jars to put it right.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="entries-title" className="space-y-4">
        <h2 id="entries-title" className="font-serif text-title">
          Recent
        </h2>
        {entries.length === 0 ? (
          <p className="text-cream/75">Nothing recorded yet.</p>
        ) : (
          <ul className="divide-y divide-cream/10 border-y border-cream/10 text-sm">
            {entries.map((e) => {
              const order = e.orderId ? readOrder(db, e.orderId) : null;
              return (
                <li key={e.id} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
                  <p className="font-semibold text-cream">
                    {e.kind === "order" ? (
                      order ? (
                        <Link href={`/admin/orders/${order.number}`} className={link}>
                          Order #{order.number}
                        </Link>
                      ) : (
                        KIND_LABELS.order
                      )
                    ) : (
                      <Link href={`/admin/stock/${e.id}`} className={link}>
                        {KIND_LABELS[e.kind]}
                      </Link>
                    )}
                    <span className="block font-normal text-cream/75">{formatEventDate(e.date)}</span>
                  </p>
                  <div>
                    <ul>
                      {e.lines.map((l) => (
                        <li key={l.sku}>
                          {e.kind === "count" ? `${l.counted} counted (${signed(l.quantity)})` : signed(l.quantity)} {l.name}
                        </li>
                      ))}
                    </ul>
                    {(e.place || e.note) && <p className="text-cream/75">{[e.place?.label, e.note].filter(Boolean).join(" · ")}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
