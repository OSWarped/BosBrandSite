import { Container, Flourish, SectionHeading } from "@/components/ui/primitives";
import { home } from "@/content/home";

const NUMERALS = ["I", "II", "III"];

export function Philosophy() {
  const { philosophy } = home;
  return (
    <section aria-labelledby="philosophy-title" className="bg-cream py-24 lg:py-32">
      <Container>
        <SectionHeading id="philosophy-title" align="center" eyebrow={philosophy.eyebrow} title={philosophy.title} />
        <Flourish className="mt-10" />

        <ul className="mt-16 grid gap-12 md:grid-cols-3 md:gap-0">
          {philosophy.themes.map((theme, i) => (
            <li
              key={theme.title}
              data-reveal
              className="px-2 text-center md:border-l md:border-gold/50 md:px-10 md:first:border-l-0"
            >
              <span aria-hidden="true" className="font-display text-4xl text-navy/80">
                {NUMERALS[i]}
              </span>
              <h3 className="mt-4 font-serif text-title">{theme.title}</h3>
              <p className="mx-auto mt-4 max-w-xs text-ink-muted">{theme.body}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
