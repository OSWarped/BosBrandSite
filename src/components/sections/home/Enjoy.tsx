import { ButtonLink, Container } from "@/components/ui/primitives";
import { home } from "@/content/home";

/**
 * “Blend It. Snack It. Bake It.” A compact band for now. When real recipe
 * photography arrives, a row of photos belongs here (no placeholders).
 */
export function Enjoy() {
  const { enjoy } = home;
  return (
    <section aria-labelledby="enjoy-title" className="border-y border-cream/10 bg-navy-soft text-cream">
      <Container className="flex flex-col items-start gap-6 py-12 md:flex-row md:items-center md:justify-between lg:py-14">
        <div>
          <h2 id="enjoy-title" className="text-headline text-cream">
            {enjoy.title}
          </h2>
          <p className="mt-2 font-serif text-xl text-cream/80 italic">
            {enjoy.line}
          </p>
        </div>
        <ButtonLink
          href={enjoy.cta.href}
          variant="inverse"
          arrow
          className="shrink-0"
        >
          {enjoy.cta.label}
        </ButtonLink>
      </Container>
    </section>
  );
}
