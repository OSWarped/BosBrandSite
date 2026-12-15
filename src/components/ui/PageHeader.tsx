import Link from "next/link";
import type { ReactNode } from "react";
import { Container, Eyebrow, Flourish, cx } from "./primitives";

type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-cream/75">
      <ol className="flex flex-wrap items-center gap-2">
        {items.map((item, i) => (
          <li key={item.label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className="text-almond">/</span>}
            {item.href ? (
              <Link href={item.href} className="underline-offset-4 hover:text-gold hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

type PageHeaderProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  aside?: ReactNode;
  className?: string;
};

/** Editorial page opener used by every inner page. */
export function PageHeader({ eyebrow, title, lede, aside, className }: PageHeaderProps) {
  return (
    <header className={cx("border-b border-cream/10 bg-navy", className)}>
      <Container className={cx("py-16 lg:py-24", Boolean(aside) && "grid items-center gap-12 lg:grid-cols-12")}>
        <div className={cx(aside ? "lg:col-span-7" : "mx-auto max-w-3xl text-center")}>
          {eyebrow && <Eyebrow className={cx("mb-6", !aside && "justify-center")}>{eyebrow}</Eyebrow>}
          <h1 className="animate-rise font-display text-display">{title}</h1>
          {lede && <p className="mt-6 animate-rise text-lede text-cream/75 [animation-delay:100ms]">{lede}</p>}
          {!aside && <Flourish className="mt-10" />}
        </div>
        {Boolean(aside) && <div className="animate-fade lg:col-span-5">{aside}</div>}
      </Container>
    </header>
  );
}

/** Honest empty state used when content hasn't been published yet. */
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border border-dashed border-almond/70 bg-navy-soft px-8 py-12 text-center">
      <h2 className="font-serif text-title">{title}</h2>
      <div className="mx-auto mt-4 max-w-xl text-cream/75">{children}</div>
    </div>
  );
}
