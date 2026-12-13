import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/Logo";
import { BagIcon } from "@/components/ui/icons";
import { Container } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { primaryNav } from "@/config/navigation";
import { getSite } from "@/lib/content";
import { MobileNav } from "./MobileNav";
import { ActiveNavList, NavList } from "./NavList";

export function SiteHeader() {
  const site = getSite();

  return (
    <header className="sticky top-0 z-40 border-b border-navy/10 bg-cream/95 backdrop-blur-sm supports-[backdrop-filter]:bg-cream/85">
      <Container className="flex h-20 items-center justify-between gap-6 lg:h-24">
        <Link href="/" className="-my-2 block shrink-0" aria-label="Bo’s home">
          <Logo variant="wordmark" alt="" priority className="h-14 w-auto lg:h-16" />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden lg:block">
          <Suspense fallback={<NavList items={primaryNav} variant="desktop" />}>
            <ActiveNavList items={primaryNav} variant="desktop" />
          </Suspense>
        </nav>

        <div className="flex items-center gap-2">
          {features.commerce && (
            <Link
              href="/cart"
              className="inline-flex size-11 items-center justify-center text-navy transition-colors hover:text-red"
            >
              <BagIcon className="size-6" />
              <span className="sr-only">Shopping bag</span>
            </Link>
          )}
          <Suspense fallback={null}>
            <MobileNav items={primaryNav} tagline={site.tagline} />
          </Suspense>
        </div>
      </Container>
    </header>
  );
}
