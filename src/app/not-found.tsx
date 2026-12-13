import type { Metadata } from "next";
import { Logo } from "@/components/brand/Logo";
import { ButtonLink, Container, TextLink } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <Container className="flex flex-col items-center py-24 text-center lg:py-32">
      <Logo variant="dachshund" alt="" className="w-48 animate-fade sm:w-64" />
      <p className="label-caps mt-10 text-red">404 · Page not found</p>
      <h1 className="mt-5 max-w-2xl animate-rise font-display text-display">This page wandered off.</h1>
      <p className="mt-6 max-w-lg text-lede text-ink-muted">
        Even the longest dachshund can’t reach every corner. The page you’re looking for may have moved or no longer
        exists.
      </p>
      <div className="mt-10 flex flex-wrap justify-center gap-4">
        <ButtonLink href="/" arrow>
          Back to home
        </ButtonLink>
        <ButtonLink href="/products" variant="secondary">
          Our products
        </ButtonLink>
      </div>
      <p className="mt-8 text-ink-muted">
        Need help? <TextLink href="/contact">Contact us</TextLink>.
      </p>
    </Container>
  );
}
