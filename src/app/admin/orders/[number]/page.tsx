import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Board, PayButtons, StepButton } from "@/components/admin/orders/Board";
import { CancelOrder, ReopenOrder } from "@/components/admin/orders/CancelOrder";
import { OrderForm } from "@/components/admin/orders/OrderForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { PAYMENT_LABELS, itemsFor, nextStep, orderTitle, orderToValues, orderableItems, stageLabel, whereOptions } from "@/lib/admin/order-editor";
import { formatCents } from "@/lib/commerce/catalog";
import { orderHistory, readContact, readOrderByNumber, removeExpiredContacts } from "@/lib/db/order-store";
import { readProducts } from "@/lib/db/product-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Order" };

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const note = "border-l-2 border-gold bg-navy-soft px-5 py-4";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function OrderPage({ params, searchParams }: PageProps<"/admin/orders/[number]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Order" />
      <Container className="max-w-3xl py-12 pb-32">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <OrderDetail params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function OrderDetail({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/orders/[number]">["params"];
  searchParams: PageProps<"/admin/orders/[number]">["searchParams"];
}) {
  await requireAdmin();
  const { number } = await params;
  const { saved, unchanged, reopened } = await searchParams;
  if (!/^\d{1,9}$/.test(number)) notFound();
  const db = getAdminDatabase();
  removeExpiredContacts(db);
  const o = readOrderByNumber(db, Number(number));
  if (!o) notFound();
  const contact = readContact(db, o.id);
  const items = itemsFor(orderableItems(readProducts(db)), o);
  const step = nextStep(o);
  const title = orderTitle(o);
  const history = orderHistory(db, o.id);
  const message = saved === "1" ? "Saved." : unchanged === "1" ? "No changes to save." : reopened === "1" ? `Reopened: ${stageLabel(o).toLowerCase()}.` : null;

  return (
    <Board>
      <div className="space-y-12">
        <p>
          <Link href="/admin/orders" className={link}>
            Back to orders
          </Link>
        </p>
        {message && (
          <p role="status" className={note}>
            {message}
          </p>
        )}

        <section aria-labelledby="summary-title" className="space-y-4">
          <h2 id="summary-title" className="font-display text-headline">
            {title}
          </h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="font-semibold text-cream">Stage</dt>
            <dd>{stageLabel(o)}</dd>
            <dt className="font-semibold text-cream">Day</dt>
            <dd>{formatEventDate(o.dueDate, { year: true })}</dd>
            <dt className="font-semibold text-cream">{o.handover.method === "pickup" ? "Pickup" : "Delivery"}</dt>
            <dd className="whitespace-pre-line">
              {o.handover.method === "pickup" ? o.handover.where.label : contact.address || (o.contactRemoved ? "Address removed" : "No address")}
            </dd>
            <dt className="font-semibold text-cream">Total</dt>
            <dd>
              {formatCents(o.amountCents)},{" "}
              {o.payment.paidOn
                ? `paid${o.payment.method ? ` (${PAYMENT_LABELS[o.payment.method].toLowerCase()})` : ""} ${formatEventDate(o.payment.paidOn, { year: true })}`
                : "not paid"}
            </dd>
            {o.handedOverOn && (
              <>
                <dt className="font-semibold text-cream">Handed over</dt>
                <dd>{formatEventDate(o.handedOverOn, { year: true })}</dd>
              </>
            )}
          </dl>
          {o.stage !== "cancelled" && (step || !o.payment.paidOn) && (
            <div className="flex flex-wrap items-start gap-3">
              {step && <StepButton orderId={o.id} from={o.stage} label={step.label} title={title} />}
              {!o.payment.paidOn && <PayButtons orderId={o.id} title={title} />}
            </div>
          )}
        </section>

        {o.stage === "cancelled" ? (
          <section aria-labelledby="reopen-title" className="space-y-4">
            <h2 id="reopen-title" className="font-serif text-title">
              Cancelled
            </h2>
            <p className="text-cream/75">This order doesn’t count toward sales. Reopen it to put it back where it was.</p>
            <ReopenOrder orderId={o.id} />
          </section>
        ) : (
          <section aria-labelledby="edit-title" className="space-y-6">
            <h2 id="edit-title" className="font-serif text-title">
              Change the order
            </h2>
            <OrderForm
              key={history[0]?.id}
              orderId={o.id}
              items={items}
              places={whereOptions(db)}
              initial={orderToValues(o, contact, items)}
              contactRemoved={o.contactRemoved}
            />
          </section>
        )}

        {o.stage !== "cancelled" && (
          <section aria-labelledby="cancel-title" className="space-y-4">
            <h2 id="cancel-title" className="font-serif text-title">
              Cancel
            </h2>
            <CancelOrder orderId={o.id} />
          </section>
        )}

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
    </Board>
  );
}
