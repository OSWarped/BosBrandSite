import { Media } from "@/components/ui/Media";
import { Container, TextLink } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { ImageAsset } from "@/content/schema";

/** The short version of how Bo’s began, in Blake’s words, with Bo. */
export function Story({ photo }: { photo: ImageAsset }) {
  const { story } = home;
  return (
    <section aria-labelledby="story-title" className="bg-cream">
      <Container className="grid items-center gap-10 py-14 md:grid-cols-12 lg:gap-16 lg:py-24">
        <Media
          asset={photo}
          sizes="(min-width: 768px) 42vw, 90vw"
          className="md:col-span-5"
        />
        <div className="md:col-span-7 lg:col-span-6 lg:col-start-7">
          <h2 id="story-title" className="text-headline text-navy">
            {story.title}
          </h2>
          <figure className="mt-6">
            <blockquote className="space-y-4 text-lede text-ink-muted">
              {story.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </blockquote>
            <figcaption className="mt-5 font-serif text-lg text-navy italic">
              — {story.signature}
            </figcaption>
          </figure>
          <TextLink href={story.cta.href} className="mt-8 inline-block text-lg">
            {story.cta.label}
          </TextLink>
        </div>
      </Container>
    </section>
  );
}
