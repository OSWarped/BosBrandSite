import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DeliveryAreaMap } from "@/components/commerce/DeliveryAreaMap";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, TextLink } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { formatCents } from "@/lib/commerce/catalog";
import { fulfillmentOptions } from "@/lib/commerce/fulfillment";
import { getFulfillment, getZipOutlines } from "@/lib/content";
import { formatTime } from "@/lib/format";
import { formatMiles } from "@/lib/geo/distance";
import { COTTAGE_FOOD_NOTICE } from "@/lib/regulatory";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Delivery & Pickup",
  description: "How Bo’s online orders are delivered locally or picked up in person.",
  path: "/delivery",
});

/**
 * Delivery and pickup information: only confirmed settings, and the dates
 * still open for orders (worked out per request). Only exists once online
 * ordering is enabled.
 */
export default function DeliveryPage() {
  if (!features.commerce) notFound();

  return (
    <>
      <PageHeader eyebrow="Ordering" title="Delivery & Pickup" />
      <Container className="max-w-3xl space-y-14 py-16 lg:py-24">
        {features.regulatoryMode === "cottage" && (
          <p role="note" className="border-l-2 border-gold bg-navy-soft px-5 py-4 text-lede text-cream/75">
            {COTTAGE_FOOD_NOTICE}
          </p>
        )}

        <Suspense fallback={<p className="text-cream/75">Loading delivery and pickup dates…</p>}>
          <DeliveryAndPickup />
        </Suspense>

        <section aria-labelledby="refunds-title">
          <h2 id="refunds-title" className="font-serif text-title">
            Refunds and problems with an order
          </h2>
          <p className="mt-4 text-cream/75">
            See our <TextLink href="/refunds">refund policy</TextLink>, or tell us privately through our{" "}
            <TextLink href="/feedback">feedback form</TextLink>.
          </p>
        </section>
      </Container>
    </>
  );
}

const weekdayName = (d: string) => d.charAt(0).toUpperCase() + d.slice(1) + "s";
const list = (items: string[]) =>
  items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

async function DeliveryAndPickup() {
  await connection();
  const data = await getFulfillment();
  const { delivery, pickup, cancelledPickups, cutoff, missedPickupNote, bookAheadWeeks } = fulfillmentOptions(features, data);
  const outlines = delivery ? (await getZipOutlines()).map((o) => o.geometry) : [];
  const deadline = cutoff && `Order by ${formatTime(cutoff)} the day before.`;
  const ahead = `the next ${bookAheadWeeks === 1 ? "week" : `${bookAheadWeeks} weeks`}`;
  const link = "underline decoration-gold underline-offset-4 hover:text-gold";

  return (
    <>
      <section aria-labelledby="delivery-title">
        <h2 id="delivery-title" className="font-serif text-title">
          Local delivery
        </h2>
        {delivery ? (
          <div className="mt-4 space-y-3 text-cream/75">
            <p>
              We deliver orders ourselves to {delivery.areaDescription}, on {list(delivery.weekdays.map(weekdayName))}. You
              choose the day; we’ll be in touch about the time. {deadline}
            </p>
            <p>
              <span className="font-semibold text-cream">ZIP codes:</span> {delivery.zipCodes.join(", ")}, within{" "}
              {formatMiles(delivery.miles)} of us. We check the distance to your address when you order.
            </p>
            {outlines.length > 0 && <DeliveryAreaMap outlines={outlines} />}
            <p>
              <span className="font-semibold text-cream">Delivery fee:</span>{" "}
              {delivery.feeCents > 0 ? formatCents(delivery.feeCents) : "Free"}
              {delivery.minimumOrderCents > 0 && `, with a ${formatCents(delivery.minimumOrderCents)} minimum order`}
            </p>
            <p>
              <span className="font-semibold text-cream">Next delivery dates:</span>{" "}
              {delivery.dates.length > 0 ? delivery.dates.map((d) => d.label).join("; ") : `None in ${ahead}.`}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-cream/75">Local delivery isn’t available right now.</p>
        )}
      </section>

      <section aria-labelledby="pickup-title">
        <h2 id="pickup-title" className="font-serif text-title">
          Pickup
        </h2>
        {pickup.length > 0 || cancelledPickups.length > 0 ? (
          <>
            {deadline && <p className="mt-4 text-cream/75">Choose a pickup when you order. {deadline}</p>}
            <ul className="mt-6 space-y-8">
              {[...pickup.map((p) => ({ ...p, cancelled: false })), ...cancelledPickups.map((p) => ({ ...p, cancelled: true }))]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((p) => (
                  <li key={p.id} className="space-y-1 text-cream/75">
                    <p className="font-semibold text-cream">
                      {p.when}
                      {p.cancelled && <span className="ml-2 label-caps text-[0.75rem] text-red-soft">Cancelled</span>}
                    </p>
                    <p className="text-cream">{p.name}</p>
                    <p>{p.address}</p>
                    <p>{p.details}</p>
                    {p.note && <p>{p.note}</p>}
                    <p>
                      <a href={p.mapUrl} className={link} rel="noopener">
                        Open {p.name} in Maps
                      </a>
                    </p>
                  </li>
                ))}
            </ul>
            {missedPickupNote && (
              <p className="mt-6 text-cream/75">
                <span className="font-semibold text-cream">If you can’t make your pickup:</span> {missedPickupNote}
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 text-cream/75">There are no pickups in {ahead}.</p>
        )}
      </section>
    </>
  );
}
