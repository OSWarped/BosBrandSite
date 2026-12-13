import { Logo } from "@/components/brand/Logo";
import { Media, PlaceholderMedia } from "@/components/ui/Media";
import { ButtonLink, Container, Flourish, SectionHeading, TextLink } from "@/components/ui/primitives";
import { getFeaturedProduct } from "@/lib/content";

/**
 * TEMPORARY — design-system preview (Stages 1–3).
 * Replaced by the real homepage in Stage 4.
 */
const swatches = [
  { name: "Midnight Navy", token: "bg-navy", hex: "#071628", text: "text-cream" },
  { name: "Signature Cream", token: "bg-cream", hex: "#FFF0CC", text: "text-navy" },
  { name: "Bo’s Red", token: "bg-red", hex: "#D81019", text: "text-cream" },
  { name: "Heritage Gold", token: "bg-gold", hex: "#C99A48", text: "text-navy" },
  { name: "Natural Almond", token: "bg-almond", hex: "#BD8654", text: "text-navy" },
];

export default function DesignSystemPreview() {
  const product = getFeaturedProduct()!;

  return (
    <>
      <Container className="py-16">
        <p className="label-caps text-red">Design-system preview (temporary)</p>

        <div className="mt-10 grid items-center gap-12 md:grid-cols-2">
          <div>
            <h1 className="font-display text-display text-navy">
              Short on Ingredients. <em className="font-serif italic">Long on Flavor.</em>
            </h1>
            <p className="mt-6 max-w-prose text-lede text-ink-muted">{product.shortDescription}</p>
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <ButtonLink href="/products/the-original" arrow>
                Meet The Original
              </ButtonLink>
              <ButtonLink href="/find-us" variant="secondary">
                Find Us Locally
              </ButtonLink>
              <TextLink href="/our-story">Our story</TextLink>
            </div>
          </div>
          <Media asset={product.images[0]} sizes="(min-width: 768px) 40vw, 90vw" className="mx-auto w-full max-w-sm" priority />
        </div>

        <ul className="mt-16 grid grid-cols-2 gap-px bg-navy/15 sm:grid-cols-5">
          {swatches.map((s) => (
            <li key={s.name} className={`${s.token} ${s.text} p-5`}>
              <span className="label-caps block">{s.name}</span>
              <span className="mt-8 block font-serif text-title">{s.hex}</span>
            </li>
          ))}
        </ul>

        <Flourish className="my-16" />

        <SectionHeading
          align="center"
          eyebrow="Section heading"
          title="Simple ingredients, exceptional flavor"
          lede="Generous whitespace, editorial serif headlines and restrained red accents."
        />

        <div className="mt-12 grid grid-cols-2 gap-6 md:grid-cols-4">
          {["Almonds", "Cashews", "Macadamias", "Coconut"].map((label) => (
            <PlaceholderMedia key={label} label={label} aspect="square" />
          ))}
        </div>
      </Container>

      <section className="bg-navy py-20 text-cream">
        <Container className="grid items-center gap-12 md:grid-cols-2">
          <SectionHeading tone="dark" eyebrow="Dark section" title="Navy sections for contrast" />
          <div className="flex flex-wrap items-center gap-6">
            <Logo variant="emblem" alt="" className="h-32 w-auto" />
            <ButtonLink href="/find-us" variant="inverse" arrow>
              Find Us
            </ButtonLink>
          </div>
        </Container>
      </section>
    </>
  );
}
