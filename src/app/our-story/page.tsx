import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { media } from "@/content/media";
import { Logo } from "@/components/brand/Logo";
import { Media } from "@/components/ui/Media";
import { PageHeader } from "@/components/ui/PageHeader";
import { DevBadge } from "@/components/ui/Pending";
import { ButtonLink, Container, Flourish, cx } from "@/components/ui/primitives";
import { getSite, getStory } from "@/lib/content";

export const metadata: Metadata = pageMetadata({
  title: "Our Story",
  description:
    "Bo’s began in 2026 in a family kitchen in Fulshear, Texas, and is named after our dapple dachshund, Bo.",
  path: "/our-story",
  image: { url: media.bo.src, width: media.bo.width, height: media.bo.height, alt: media.bo.alt },
});

const isDev = process.env.NODE_ENV === "development";

export default function OurStoryPage() {
  const site = getSite();
  // Sections the family hasn't written yet are hidden publicly (shown, badged, in development).
  const sections = getStory().filter((s) => s.body.status === "verified" || isDev);

  return (
    <>
      <PageHeader
        eyebrow="Our story"
        title="The story behind the jar."
        lede={`Bo’s was founded in ${site.foundedYear} in ${site.location.city}, ${site.location.region}.`}
        aside={<Logo variant="full" alt="Bo’s logo featuring Bo the dapple dachshund" preload className="mx-auto h-auto w-full max-w-md" />}
      />

      <Container className="py-20 lg:py-28">
        <div className="space-y-24 lg:space-y-32">
          {sections.map((section, i) => {
            const paragraphs = section.body.status === "verified" ? section.body.value : section.body.draft;
            return (
              <section
                key={section.id}
                aria-labelledby={`story-${section.id}`}
                className={section.image ? "grid items-center gap-12 lg:grid-cols-12 lg:gap-20" : undefined}
              >
                {section.image && (
                  <div data-reveal className={cx("lg:col-span-5", i % 2 === 1 && "lg:order-last")}>
                    <Media asset={section.image} sizes="(min-width: 1024px) 38vw, 90vw" />
                  </div>
                )}
                <div className={cx(section.image ? "lg:col-span-7" : "mx-auto max-w-3xl text-center")}>
                  {section.body.status === "pending" && <DevBadge>Pending: {section.body.note}</DevBadge>}
                  <h2 id={`story-${section.id}`} className="text-headline">
                    {section.heading}
                  </h2>
                  <div className="mt-8 space-y-5 text-lede text-ink-muted">
                    {(paragraphs ?? ["(Not yet written.)"]).map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        <Flourish className="mt-24" />
        <div className="mt-12 flex flex-wrap justify-center gap-4">
          <ButtonLink href="/products/the-original" arrow>
            Meet The Original
          </ButtonLink>
          <ButtonLink href="/find-us" variant="secondary">
            Find Us Locally
          </ButtonLink>
        </div>
      </Container>
    </>
  );
}
