import { cacheLife } from "next/cache";
import { EventList } from "@/components/markets/EventList";
import { Media } from "@/components/ui/Media";
import { ButtonLink, Container, SectionHeading } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { ImageAsset } from "@/content/schema";
import { getUpcomingEvents } from "@/lib/content";

/** Next few market dates. Cached and refreshed hourly so past dates drop off without a redeploy. */
async function UpcomingDates() {
  "use cache";
  cacheLife("hours");

  const events = getUpcomingEvents().slice(0, 3);
  if (events.length === 0) {
    return (
      <p className="border-l-2 border-red pl-5 text-lede text-ink-muted">{home.markets.noEvents}</p>
    );
  }
  return <EventList events={events} />;
}

export function FarmersMarkets({ boothImage }: { boothImage: ImageAsset }) {
  const copy = home.markets;
  return (
    <section aria-labelledby="markets-title" className="bg-paper py-24 lg:py-32">
      <Container className="grid items-center gap-14 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-6">
          <SectionHeading id="markets-title" eyebrow={copy.eyebrow} title={copy.title} lede={copy.lede} />
          <div className="mt-10">
            <UpcomingDates />
          </div>
          <ButtonLink href={copy.cta.href} arrow className="mt-10">
            {copy.cta.label}
          </ButtonLink>
        </div>
        <div data-reveal className="lg:col-span-6">
          <Media asset={boothImage} sizes="(min-width: 1024px) 45vw, 90vw" />
        </div>
      </Container>
    </section>
  );
}
