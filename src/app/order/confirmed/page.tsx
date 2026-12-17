import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClearBag } from "@/components/commerce/ClearBag";
import { PageHeader } from "@/components/ui/PageHeader";
import { ButtonLink, Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { formatCents } from "@/lib/commerce/catalog";
import { loadOrder, producerLine } from "@/lib/commerce/orders";
import { getStripe } from "@/lib/commerce/stripe";

export const metadata: Metadata = { title: "Order Confirmed", robots: { index: false, follow: false } };

/**
 * Where Stripe Checkout sends the shopper after paying. The heading and
 * layout prerender; the order details stream in once Stripe confirms the
 * session. Returns 404 while commerce is off.
 */
export default function OrderConfirmedPage({ searchParams }: PageProps<"/order/confirmed">) {
  if (!features.commerce) notFound();
  return (
    <>
      <PageHeader eyebrow="Thank you" title="Your order" />
      <Container className="py-16 lg:py-20">
        <Suspense fallback={<p className="text-cream/75">Checking your order…</p>}>
          <OrderDetails searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function OrderDetails({ searchParams }: { searchParams: PageProps<"/order/confirmed">["searchParams"] }) {
  const { session_id } = await searchParams;
  // The Stripe client reads the clock (request timing), so this part is never prerendered.
  await io();
  const order = await loadOrder(getStripe(), session_id);

  if (!order) {
    return (
      <div className="max-w-prose">
        <h2 className="font-serif text-title">We couldn’t find that order</h2>
        <p className="mt-3 text-cream/75">
          If you completed a payment, Stripe will email your receipt. Your bag hasn’t been changed.
        </p>
        <ButtonLink href="/cart" variant="secondary" className="mt-8">
          Return to your bag
        </ButtonLink>
      </div>
    );
  }

  // The label's operator identification, given only after payment (cottage food rules).
  const producer = producerLine(getEnv(), features.regulatoryMode);

  return (
    <div className="max-w-2xl">
      <ClearBag order={{ reference: order.reference, totalCents: order.totalCents }} />
      <h2 className="font-serif text-title">
        {order.payment === "paid" ? "Thank you, your order is placed" : "Thank you, your payment is processing"}
      </h2>
      <p className="mt-3 text-cream/75">
        Order reference <strong className="text-cream">{order.reference}</strong>. A confirmation email is on its way to
        the address you gave at checkout.
      </p>
      {order.fulfillment?.method === "delivery" && (
        <p className="mt-3 text-cream/75">
          We’ll deliver your order ourselves on {order.fulfillment.day}, and contact you if anything changes.
        </p>
      )}
      {order.fulfillment?.method === "pickup" && (
        <div className="mt-3 space-y-2 text-cream/75">
          <p>
            Pickup: {order.fulfillment.location}, {order.fulfillment.window}. We’ll contact you if anything changes.
          </p>
          {order.fulfillment.address && <p>{order.fulfillment.address}</p>}
          {order.fulfillment.details && <p>{order.fulfillment.details}</p>}
          {order.fulfillment.mapUrl && (
            <p>
              <a href={order.fulfillment.mapUrl} className="underline decoration-gold underline-offset-4 hover:text-gold" rel="noopener">
                Open in Maps
              </a>
            </p>
          )}
          {order.fulfillment.missedNote && (
            <p>
              <strong className="text-cream">If you can’t make it:</strong> {order.fulfillment.missedNote}
            </p>
          )}
        </div>
      )}

      <section aria-labelledby="order-items" className="mt-10 border-y border-cream/15 py-6">
        <h3 id="order-items" className="sr-only">
          Items ordered
        </h3>
        <ul className="space-y-3">
          {order.lines.map((line, i) => (
            <li key={i} className="flex justify-between gap-6">
              <span>
                {line.description} <span className="text-cream/75">× {line.quantity}</span>
              </span>
              <span>{formatCents(line.totalCents)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-6 space-y-2 border-t border-cream/15 pt-6 text-sm">
          <Row label="Subtotal" cents={order.subtotalCents} />
          {order.discountCents > 0 && <Row label="Discount" cents={-order.discountCents} />}
          {order.shippingCents > 0 && <Row label="Shipping" cents={order.shippingCents} />}
          {order.taxCents > 0 && <Row label="Tax" cents={order.taxCents} />}
          <div className="flex justify-between pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd>{formatCents(order.totalCents)}</dd>
          </div>
        </dl>
      </section>

      {producer && (
        <p className="mt-8 text-sm text-cream/75">
          <span className="font-semibold text-cream">Producer:</span> {producer}
        </p>
      )}

      <ButtonLink href="/products" variant="secondary" className="mt-10">
        Back to our products
      </ButtonLink>
    </div>
  );
}

function Row({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents)}</dd>
    </div>
  );
}
