import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmDelete } from "@/components/admin/markets/ConfirmDelete";
import { DateForm } from "@/components/admin/markets/DateForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { eventToValues } from "@/lib/admin/market-editor";
import { readEvent, readMarket } from "@/lib/db/market-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Edit market date" };

export default function EditDatePage({ params }: PageProps<"/admin/markets/[id]/dates/[eventId]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit market date" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({ params }: { params: PageProps<"/admin/markets/[id]/dates/[eventId]">["params"] }) {
  await requireAdmin();
  const { id, eventId } = await params;
  const db = getAdminDatabase();
  const event = readEvent(db, eventId);
  const market = readMarket(db, id);
  if (!event || !market || event.marketId !== id) notFound();

  return (
    <div className="max-w-2xl space-y-10">
      <p>
        <Link href={`/admin/markets/${id}`} className="underline decoration-gold underline-offset-4 hover:text-gold">
          Back to {market.name}
        </Link>
      </p>
      <h2 className="font-display text-headline">
        {market.name}, {formatEventDate(event.date)}
      </h2>
      <p className="text-cream/75">
        To tell visitors a date is off, set it to <strong className="text-cream">Cancelled</strong> (with a note if you like):
        it stays on Find Us, marked cancelled, until the day passes. Delete it only if it was added by mistake.
      </p>
      <DateForm eventId={eventId} initial={eventToValues(event)} />
      <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
        <h2 id="delete-title" className="font-serif text-title">
          Delete
        </h2>
        <ConfirmDelete kind="date" id={eventId} statement="Delete this date. It disappears from Find Us; its history is kept." />
      </section>
    </div>
  );
}
