import Image from "next/image";
import { Media } from "@/components/ui/Media";
import { Container, TextLink } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { ImageAsset } from "@/content/schema";

/**
 * The short version of how Bo’s began, in Blake’s words, with Bo. The lake
 * photo is cropped square and zoomed in on Bo (he sits near the middle of
 * the frame); the browser crops, the file stays as supplied.
 */
export function Story({ photo }: { photo: ImageAsset }) {
  const { story } = home;
  return (
    <section aria-labelledby="story-title" className="bg-navy text-cream">
      <Container className="grid items-center gap-10 py-14 md:grid-cols-12 lg:gap-16 lg:py-24">
        {photo.kind === "image" ? (
          <div className="relative aspect-square overflow-hidden md:col-span-5">
            <Image
              src={photo.src}
              alt={photo.alt}
              fill
              // Zoomed 1.5x, so request more pixels than the box shows.
              sizes="(min-width: 768px) 60vw, 150vw"
              className="origin-[48%_52%] scale-150 object-cover object-[48%_52%]"
            />
          </div>
        ) : (
          <Media asset={photo} sizes="(min-width: 768px) 42vw, 90vw" className="md:col-span-5" />
        )}
        <div className="md:col-span-7 lg:col-span-6 lg:col-start-7">
          <h2 id="story-title" className="text-headline text-cream">
            {story.title}
          </h2>
          <figure className="mt-6">
            <blockquote className="space-y-4 text-lede text-cream/80">
              {story.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </blockquote>
            <figcaption className="mt-5 font-serif text-lg text-gold italic">— {story.signature}</figcaption>
          </figure>
          <TextLink href={story.cta.href} className="mt-8 inline-block text-lg text-cream hover:text-gold">
            {story.cta.label}
          </TextLink>
        </div>
      </Container>
    </section>
  );
}
