import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, TextLink } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { formatCents } from "@/lib/commerce/catalog";
import { fulfillmentOptions } from "@/lib/commerce/fulfillment";
import { getFulfillmentSettings } from "@/lib/content";
import { COTTAGE_FOOD_NOTICE } from "@/lib/regulatory";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Delivery & Pickup",
  description: "How Bo’s online orders are delivered locally or picked up in person.",
  path: "/delivery",
});

/**
 * Delivery and pickup information. Shows only confirmed settings from
 * src/content/fulfillment.ts. Only exists once online ordering is enabled.
 */
export default function DeliveryPage() {
  if (!features.commerce) notFound();
  const { delivery, pickup } = fulfillmentOptions(features, getFulfillmentSettings());

  return (
    <>
      <PageHeader eyebrow="Ordering" title="Delivery & Pickup" />
      <Container className="max-w-3xl space-y-14 py-16 lg:py-24">
        {features.regulatoryMode === "cottage" && (
          <p role="note" className="border-l-2 border-gold bg-navy-soft px-5 py-4 text-lede text-cream/75">
            {COTTAGE_FOOD_NOTICE}
          </p>
        )}

        <section aria-labelledby="delivery-title">
          <h2 id="delivery-title" className="font-serif text-title">
            Local delivery
          </h2>
          {delivery ? (
            <div className="mt-4 space-y-3 text-cream/75">
              <p>We deliver orders ourselves to {delivery.areaDescription}.</p>
              <p>
                <span className="font-semibold text-cream">ZIP codes:</span> {delivery.zipCodes.join(", ")}
              </p>
              <p>
                <span className="font-semibold text-cream">Delivery days:</span> {delivery.days.join(", ")}
              </p>
              <p>
                <span className="font-semibold text-cream">Delivery fee:</span>{" "}
                {delivery.feeCents > 0 ? formatCents(delivery.feeCents) : "Free"}
                {delivery.minimumOrderCents > 0 && `, with a ${formatCents(delivery.minimumOrderCents)} minimum order`}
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
          {pickup.length > 0 ? (
            <ul className="mt-4 space-y-6">
              {pickup.map((loc) => (
                <li key={loc.id} className="text-cream/75">
                  <p className="font-semibold text-cream">{loc.name}</p>
                  <p>{loc.description}</p>
                  {loc.address && <p>{loc.address}</p>}
                  <p>
                    <span className="font-semibold text-cream">Pickup times:</span> {loc.windows.join("; ")}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-cream/75">Pickup isn’t available right now.</p>
          )}
        </section>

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
