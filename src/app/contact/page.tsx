import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { ContactForm } from "@/components/forms/ContactForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pending } from "@/components/ui/Pending";
import { Container } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { inquiryCategories } from "@/content/contact";
import { getSite } from "@/lib/content";

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description:
    "Get in touch with Bo’s about our products, farmers markets, wholesale and retail partnerships, or customer support.",
  path: "/contact",
});

export default function ContactPage() {
  const site = getSite();

  return (
    <>
      <PageHeader
        eyebrow="Contact"
        title="We’d love to hear from you."
        lede="Questions about The Original, our market schedule, or carrying Bo’s in your store? Send us a note."
      />

      <Container className="grid gap-16 py-16 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-7">
          <ContactForm connected={getEnv().CONTACT_EMAIL_PROVIDER !== "none"} />
        </div>

        <aside className="space-y-10 lg:col-span-4 lg:col-start-9">
          <div>
            <h2 className="label-caps text-[0.75rem]">We can help with</h2>
            <ul className="mt-4 space-y-2 font-serif text-lg">
              {inquiryCategories.map((c) => (
                <li key={c.value}>{c.label}</li>
              ))}
            </ul>
          </div>

          <Pending value={site.contact.email} fallback={null}>
            {(email) => (
              <div>
                <h2 className="label-caps text-[0.75rem]">Email</h2>
                <a href={`mailto:${email}`} className="mt-3 inline-block underline underline-offset-4 hover:text-gold">
                  {email}
                </a>
              </div>
            )}
          </Pending>

          <div className="border-t border-cream/15 pt-8 text-cream/75">
            <p>
              Looking for us in person? See our{" "}
              <Link href="/find-us" className="underline underline-offset-4 hover:text-gold">
                farmers market schedule
              </Link>
              . Quick answers may be in our{" "}
              <Link href="/faq" className="underline underline-offset-4 hover:text-gold">
                FAQ
              </Link>
              .
            </p>
          </div>
        </aside>
      </Container>
    </>
  );
}
