import { newsletterConnected } from "@/components/forms/NewsletterSignup";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { pageMetadata, seoContext } from "@/lib/seo";
import { marketEventLd } from "@/lib/structured-data";
import { cacheLife } from "next/cache";
import { EventList } from "@/components/markets/EventList";
import { Media } from "@/components/ui/Media";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import {
  ButtonLink,
  Container,
  SectionHeading,
  TextLink,
} from "@/components/ui/primitives";
import {
  directionsFor,
  getMarkets,
  getMedia,
  getRetailPartners,
  getUpcomingEvents,
} from "@/lib/content";

export const metadata: Metadata = pageMetadata({
  title: "Find Us",
  description:
    "Find Bo’s mixed nut butter at local farmers markets in the Fulshear, Texas area. Upcoming market dates, hours and directions.",
  path: "/find-us",
});

/**
 * Upcoming dates, refreshed hourly so past events drop off automatically,
 * and at once when markets are edited in /admin (the markets cache tag).
 */
async function UpcomingEvents() {
  "use cache";
  cacheLife("hours");

  const events = await getUpcomingEvents();
  if (events.length === 0) {
    return (
      <EmptyState title="Market dates coming soon">
        <p>
          We’re lining up our first farmers markets now. Dates and locations
          will be posted here as soon as they’re confirmed.
          {newsletterConnected() && (
            <>
              {" "}
              <TextLink href="#newsletter">Join our email list</TextLink> to
              hear first.
            </>
          )}
        </p>
      </EmptyState>
    );
  }
  const ctx = seoContext();
  return (
    <>
      <JsonLd nodes={events.map((e) => marketEventLd(e, ctx))} />
      <EventList events={events} />
    </>
  );
}

export default async function FindUsPage() {
  const markets = await getMarkets();
  const partners = getRetailPartners();

  return (
    <>
      <PageHeader
        eyebrow="Find us"
        title="Come find us at the market."
        lede="Bo’s is starting close to home, at local farmers markets. Here’s where we’ll be."
      />

      <section aria-labelledby="upcoming" className="bg-navy py-20 lg:py-24">
        <Container className="grid gap-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <SectionHeading
              id="upcoming"
              eyebrow="Upcoming dates"
              title="Market schedule"
            />
            <div className="mt-10">
              <UpcomingEvents />
            </div>
          </div>
          <div data-reveal className="lg:col-span-5">
            <Media
              asset={getMedia().marketBooth}
              sizes="(min-width: 1024px) 38vw, 90vw"
            />
          </div>
        </Container>
      </section>

      {markets.length > 0 && (
        <section aria-labelledby="markets" className="bg-navy-soft py-20 lg:py-24">
          <Container>
            <SectionHeading
              id="markets"
              eyebrow="Where we sell"
              title="Our farmers markets"
            />
            <ul className="mt-12 grid gap-10 md:grid-cols-2">
              {markets.map((m) => (
                <li key={m.id} className="border-t border-cream/20 pt-6">
                  <h3 className="font-serif text-title">{m.name}</h3>
                  {m.description && (
                    <p className="mt-2 text-cream/75">{m.description}</p>
                  )}
                  <address className="mt-4 not-italic">
                    {m.address.street}
                    <br />
                    {m.address.city}, {m.address.state} {m.address.postalCode}
                  </address>
                  {m.regularSchedule && (
                    <p className="mt-2 text-cream/75">{m.regularSchedule}</p>
                  )}
                  <p className="mt-4 flex flex-wrap gap-6 text-sm">
                    <a
                      href={directionsFor(m)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 hover:text-gold"
                    >
                      Directions
                      <span className="sr-only">
                        {" "}
                        to {m.name} (opens in a new tab)
                      </span>
                    </a>
                    {m.websiteUrl && (
                      <a
                        href={m.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 hover:text-gold"
                      >
                        Market website
                        <span className="sr-only">
                          {" "}
                          for {m.name} (opens in a new tab)
                        </span>
                      </a>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {partners.length > 0 && (
        <section
          aria-labelledby="retailers"
          className="bg-navy py-20 lg:py-24"
        >
          <Container>
            <SectionHeading
              id="retailers"
              eyebrow="In stores"
              title="Retail partners"
            />
            <ul className="mt-12 grid gap-10 md:grid-cols-3">
              {partners.map((p) => (
                <li key={p.id} className="border-t border-cream/20 pt-6">
                  <h3 className="font-serif text-xl">{p.name}</h3>
                  <address className="mt-3 not-italic text-cream/75">
                    {p.address.street}
                    <br />
                    {p.address.city}, {p.address.state} {p.address.postalCode}
                  </address>
                  {p.websiteUrl && (
                    <a
                      href={p.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-block text-sm underline underline-offset-4 hover:text-gold"
                    >
                      Visit website
                      <span className="sr-only">
                        {" "}
                        for {p.name} (opens in a new tab)
                      </span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      <section
        aria-labelledby="partner-with-us"
        className="bg-navy-soft py-20 text-cream"
      >
        <Container className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div>
            <h2 id="partner-with-us" className="font-serif text-title">
              Run a market or a shop?
            </h2>
            <p className="mt-3 max-w-xl text-cream/80">
              We’d love to hear about farmers market, retail and wholesale
              opportunities.
            </p>
          </div>
          <ButtonLink href="/contact" variant="inverse" arrow>
            Get in touch
          </ButtonLink>
        </Container>
      </section>
    </>
  );
}
