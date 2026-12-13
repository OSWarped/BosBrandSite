import { Logo } from "@/components/brand/Logo";
import { Media } from "@/components/ui/Media";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { home } from "@/content/home";
import type { ImageAsset } from "@/content/schema";

export function MeetBo({ photo }: { photo: ImageAsset }) {
  const { meetBo } = home;
  return (
    <section aria-labelledby="meet-bo-title" className="overflow-hidden bg-navy py-24 text-cream lg:py-32">
      <Container className="grid items-center gap-14 lg:grid-cols-12 lg:gap-20">
        <div data-reveal className="relative mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
          <Media asset={photo} sizes="(min-width: 1024px) 36vw, 90vw" />
          <Logo variant="emblem" alt="" className="absolute -right-4 -bottom-8 w-28 sm:w-36" />
        </div>

        <div className="lg:col-span-7">
          <Eyebrow tone="gold">{meetBo.eyebrow}</Eyebrow>
          <h2 id="meet-bo-title" className="mt-5 text-headline text-cream">
            {meetBo.title}
          </h2>
          <div className="mt-8 max-w-xl space-y-5 text-lede text-cream/80">
            {meetBo.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <ButtonLink href={meetBo.cta.href} variant="inverse" arrow className="mt-10">
            {meetBo.cta.label}
          </ButtonLink>
        </div>
      </Container>
    </section>
  );
}
