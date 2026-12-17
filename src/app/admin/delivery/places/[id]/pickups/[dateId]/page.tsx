import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmDelete } from "@/components/admin/delivery/ConfirmDelete";
import { PickupDateForm } from "@/components/admin/delivery/PickupDateForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { pickupDateToValues } from "@/lib/admin/fulfillment-editor";
import { readPickupDate, readPlace } from "@/lib/db/fulfillment-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Edit pickup" };

export default function EditPickupPage({ params }: PageProps<"/admin/delivery/places/[id]/pickups/[dateId]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit pickup" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({ params }: { params: PageProps<"/admin/delivery/places/[id]/pickups/[dateId]">["params"] }) {
  await requireAdmin();
  const { id, dateId } = await params;
  const db = getAdminDatabase();
  const pickup = readPickupDate(db, dateId);
  const place = readPlace(db, id);
  if (!pickup || !place || pickup.placeId !== id) notFound();

  return (
    <div className="max-w-2xl space-y-10">
      <p>
        <Link href={`/admin/delivery/places/${id}`} className="underline decoration-gold underline-offset-4 hover:text-gold">
          Back to {place.name}
        </Link>
      </p>
      <h2 className="font-display text-headline">
        {place.name}, {formatEventDate(pickup.date)}
      </h2>
      <p role="note" className="border-l-2 border-gold bg-navy-soft px-5 py-4 text-sm text-cream/75">
        <strong className="text-cream">Anyone who already ordered for this pickup</strong> isn’t told automatically if you
        change, cancel or delete it. Their order emails have their contact details: get in touch with them yourself.
      </p>
      <p className="text-cream/75">
        To call a pickup off, set it to <strong className="text-cream">Cancelled</strong>: it stops being offered and shows as
        cancelled on the Delivery & pickup page. Delete it only if it was added by mistake.
      </p>
      <PickupDateForm dateId={dateId} initial={pickupDateToValues(pickup)} />
      <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
        <h2 id="delete-title" className="font-serif text-title">
          Delete
        </h2>
        <ConfirmDelete kind="pickup" id={dateId} statement="Delete this pickup. It’s no longer offered or shown; its history is kept." />
      </section>
    </div>
  );
}
