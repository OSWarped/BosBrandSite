import Link from "next/link";
import type { ComponentProps, ElementType, ReactNode } from "react";
import { ArrowRightIcon } from "./icons";

export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");

// ---------------------------------------------------------------------------

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("mx-auto w-full max-w-7xl px-6 sm:px-8 lg:px-12", className)}>{children}</div>;
}

// ---------------------------------------------------------------------------

const buttonStyles = {
  /** Red — reserved for primary calls to action. */
  primary: "bg-red text-cream hover:bg-red-deep border-red hover:border-red-deep",
  /** Outlined. The site is navy throughout, so secondary and inverse now look the same. */
  secondary: "border-cream/70 text-cream hover:bg-cream hover:text-navy hover:border-cream",
  inverse: "border-cream/70 text-cream hover:bg-cream hover:text-navy hover:border-cream",
} as const;

/** Classes for a button-shaped control, shared by ButtonLink and plain <button>s. */
export const buttonClass = (variant: keyof typeof buttonStyles = "primary", className?: string) =>
  cx(
    "group inline-flex min-h-12 items-center justify-center gap-3 rounded-xs border px-7 py-3",
    "text-[0.8125rem] font-semibold tracking-[0.14em] uppercase transition-colors duration-300",
    "disabled:cursor-not-allowed disabled:opacity-60",
    buttonStyles[variant],
    className,
  );

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: keyof typeof buttonStyles;
  arrow?: boolean;
};

export function ButtonLink({ variant = "primary", arrow, className, children, ...props }: ButtonLinkProps) {
  return (
    <Link {...props} className={buttonClass(variant, className)}>
      {children}
      {arrow && (
        <ArrowRightIcon className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
      )}
    </Link>
  );
}

/** Understated text link with an animated underline. */
export function TextLink({ className, children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className={cx(
        "underline decoration-current/30 decoration-1 underline-offset-[6px] transition-colors hover:decoration-gold",
        className,
      )}
    >
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------

/** Small caps label above a heading. Always gold: red text is too dark to read on navy. `tone` is kept for callers. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string; tone?: "red" | "gold" }) {
  return (
    <p className={cx("label-caps flex items-center gap-3", "text-gold", className)}>
      <span aria-hidden="true" className="h-px w-8 bg-current" />
      {children}
    </p>
  );
}

type SectionHeadingProps = {
  eyebrow?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  as?: ElementType;
  align?: "left" | "center";
  tone?: "light" | "dark";
  className?: string;
  id?: string;
};

export function SectionHeading({
  eyebrow,
  title,
  lede,
  as: Heading = "h2",
  align = "left",
  tone = "light",
  className,
  id,
}: SectionHeadingProps) {
  const dark = tone === "dark";
  return (
    <div className={cx(align === "center" && "mx-auto text-center", "max-w-3xl", className)}>
      {eyebrow && (
        <Eyebrow tone={dark ? "gold" : "red"} className={cx("mb-5", align === "center" && "justify-center")}>
          {eyebrow}
        </Eyebrow>
      )}
      <Heading id={id} className={cx("text-headline", dark ? "text-cream" : "text-cream")}>
        {title}
      </Heading>
      {lede && <p className={cx("mt-6 text-lede", dark ? "text-cream/80" : "text-cream/75")}>{lede}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Vintage-inspired divider: hairline · diamond · hairline, in Heritage Gold. */
export function Flourish({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx("flex items-center justify-center gap-3 text-gold", className)}>
      <span className="h-px w-16 bg-current" />
      <span className="size-1.5 rotate-45 bg-current" />
      <span className="h-px w-16 bg-current" />
    </div>
  );
}
