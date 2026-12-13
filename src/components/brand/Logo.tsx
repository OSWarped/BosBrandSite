import Image from "next/image";

/**
 * Renders ONLY the official supplied Bo’s artwork. Never recreate the
 * wordmark with a font or substitute other artwork.
 */
const LOGOS = {
  full: { src: "/branding/01_Full_Primary_Logo.svg", width: 759, height: 388 },
  wordmark: { src: "/branding/02_Primary_Wordmark.svg", width: 379, height: 224 },
  emblem: { src: "/branding/03_Round_Emblem.svg", width: 361, height: 363 },
  horizontal: { src: "/branding/04_Horizontal_Logo.svg", width: 504, height: 129 },
  dachshund: { src: "/branding/05_Bo_Dapple_Icon.svg", width: 264, height: 159 },
  badge: { src: "/branding/06_Heritage_Badge.svg", width: 278, height: 188 },
  mono: { src: "/branding/07_Single_Color_Mark.svg", width: 240, height: 148 },
  "wordmark-cream": { src: "/branding/08_Master_Wordmark_Cream.svg", width: 531, height: 330 },
  "wordmark-navy": { src: "/branding/09_Master_Wordmark_Navy.svg", width: 531, height: 330 },
} as const;

export type LogoVariant = keyof typeof LOGOS;

type LogoProps = {
  variant: LogoVariant;
  className?: string;
  /** Accessible name. Pass "" when purely decorative. */
  alt?: string;
  priority?: boolean;
};

export function Logo({ variant, className, alt = "Bo’s", priority }: LogoProps) {
  const logo = LOGOS[variant];
  return (
    <Image
      src={logo.src}
      width={logo.width}
      height={logo.height}
      alt={alt}
      className={className}
      priority={priority}
      unoptimized
    />
  );
}
