import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import type { LegalDoc } from "@/content/legal";
import { formatEventDate } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";

/** Draft legal pages are kept out of search engines until approved. */
export function legalMetadata(doc: LegalDoc, description: string, path: string): Metadata {
  return pageMetadata({ title: doc.title, description, path, noindex: !doc.approved });
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <>
      <PageHeader
        eyebrow="Legal"
        title={doc.title}
        lede={doc.effectiveDate ? `Effective ${formatEventDate(doc.effectiveDate, { year: true })}` : undefined}
      />
      <Container className="max-w-3xl py-16 lg:py-24">
        {!doc.approved && (
          <div role="note" className="mb-14 border-2 border-red bg-navy-soft px-6 py-5">
            <p className="label-caps text-gold">Draft: pending legal review</p>
            <p className="mt-2 text-cream/75">
              This page is a placeholder template and has not yet been reviewed or approved. It will be updated before
              launch.
            </p>
          </div>
        )}
        <div className="space-y-12">
          {doc.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-serif text-title">{section.heading}</h2>
              <div className="mt-4 space-y-4 text-lg text-cream/75">
                {section.body.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Container>
    </>
  );
}
