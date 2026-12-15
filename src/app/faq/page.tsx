import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EmptyState, PageHeader } from "@/components/ui/PageHeader";
import { ButtonLink, Container } from "@/components/ui/primitives";
import { features } from "@/config/features";
import { getPublishedFaqs } from "@/lib/content";
import { COTTAGE_FOOD_NOTICE } from "@/lib/regulatory";

export const metadata: Metadata = pageMetadata({
  title: "Frequently Asked Questions",
  description: "Answers to common questions about Bo’s mixed nut butter, where to buy it, and what’s next.",
  path: "/faq",
});

export default function FaqPage() {
  // Only verified answers are ever returned; pending ones stay unpublished.
  const faqs = getPublishedFaqs();

  return (
    <>
      <PageHeader eyebrow="FAQ" title="Questions & answers." lede="The things people ask us most often." />

      <Container className="max-w-3xl py-16 lg:py-24">
        {features.commerce && features.regulatoryMode === "cottage" && (
          <p role="note" className="mb-12 border-l-2 border-gold bg-navy-soft px-5 py-4 text-cream/75">
            {COTTAGE_FOOD_NOTICE}
          </p>
        )}
        {faqs.length === 0 ? (
          <EmptyState title="Answers coming soon">In the meantime, feel free to send us a question.</EmptyState>
        ) : (
          <div className="divide-y divide-cream/15 border-y border-cream/15">
            {faqs.map((faq) => (
              <details key={faq.id} id={faq.id} className="group py-2" name="faq">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 font-serif text-xl marker:hidden hover:text-gold [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <span aria-hidden="true" className="relative size-4 shrink-0">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-current" />
                    <span className="absolute inset-y-0 left-1/2 w-px bg-current transition-transform duration-300 group-open:scale-y-0" />
                  </span>
                </summary>
                <p className="pb-6 text-lg text-cream/75">{faq.answer.value}</p>
              </details>
            ))}
          </div>
        )}

        <div className="mt-16 text-center">
          <p className="font-serif text-title">Have another question?</p>
          <ButtonLink href="/contact" arrow className="mt-6">
            Contact us
          </ButtonLink>
        </div>
      </Container>
    </>
  );
}
