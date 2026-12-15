import Link from "next/link";
import { cacheLife } from "next/cache";
import { Logo } from "@/components/brand/Logo";
import {
  NewsletterFooter,
  newsletterConnected,
} from "@/components/forms/NewsletterSignup";
import { Container } from "@/components/ui/primitives";
import { Pending } from "@/components/ui/Pending";
import { features } from "@/config/features";
import { commerceLegalNav, footerNav, legalNav } from "@/config/navigation";
import { getSite } from "@/lib/content";

const linkClass = "text-cream/80 transition-colors hover:text-gold";

export function SiteFooter() {
  const site = getSite();
  const legal = features.commerce
    ? [...legalNav, ...commerceLegalNav]
    : legalNav;

  return (
    <footer className="border-t border-cream/10 bg-navy text-cream">
      <Container className="pt-14 pb-8 lg:pt-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12 lg:gap-14">
          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-4">
            <Link href="/" className="inline-block" aria-label="Bo’s home">
              <Logo variant="wordmark-cream" alt="" className="h-20 w-auto" />
            </Link>
            <p className="mt-5 font-serif text-xl text-cream italic">
              {/* One sentence per line, so it never breaks as “Long / on Flavor.” */}
              {site.tagline.split(/(?<=\.)\s+/).map((line, i) => (
                <span key={line} className="block">
                  {i > 0 && " "}
                  {line}
                </span>
              ))}
            </p>
            <p className="mt-3 text-cream/70">
              Made in {site.location.city}, {site.location.region}. Est.{" "}
              {site.foundedYear}.
            </p>
          </div>

          {/* Navigation */}
          {footerNav.map((group) => (
            <nav
              key={group.heading}
              aria-label={group.heading}
              className="lg:col-span-2"
            >
              <h2 className="label-caps text-gold">{group.heading}</h2>
              <ul className="mt-4 space-y-2.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={linkClass}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          {/* Contact & social */}
          <div className="lg:col-span-4">
            <h2 className="label-caps text-gold">Get in touch</h2>
            <div className="mt-4 space-y-2.5 text-cream/80">
              <Pending
                value={site.contact.email}
                fallback={
                  <Link href="/contact" className={linkClass}>
                    Send us a message
                  </Link>
                }
              >
                {(email) => (
                  <a href={`mailto:${email}`} className={linkClass}>
                    {email}
                  </a>
                )}
              </Pending>
              <Pending value={site.social} fallback={null}>
                {(links) => (
                  <ul className="flex flex-wrap gap-x-5 gap-y-2">
                    {links.map((s) => (
                      <li key={s.network}>
                        <a
                          href={s.url}
                          className={linkClass}
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          {s.network.charAt(0).toUpperCase() +
                            s.network.slice(1)}
                          <span className="sr-only">
                            {" "}
                            ({s.handle}, opens in a new tab)
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </Pending>
            </div>
          </div>
        </div>

        {newsletterConnected() && (
          <div className="mt-12 border-t border-cream/15 pt-10">
            <NewsletterFooter />
          </div>
        )}

        <div className="mt-12 border-t border-cream/15 pt-8 flex flex-col items-center justify-between gap-6 text-sm text-cream/70 md:flex-row">
          <Copyright brand={site.name} />
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2">
            {legal.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={linkClass}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </footer>
  );
}

async function Copyright({ brand }: { brand: string }) {
  "use cache";
  cacheLife("days");
  const year = new Date().getFullYear();
  const legalName = getSite().legalName;
  return (
    <p>
      © {year}{" "}
      <Pending value={legalName} fallback={brand}>
        {(name) => name}
      </Pending>
      . All rights reserved.
    </p>
  );
}
