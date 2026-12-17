import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmDelete } from "@/components/admin/delivery/ConfirmDelete";
import { PickupDateForm } from "@/components/admin/delivery/PickupDateForm";
import { PlaceForm } from "@/components/admin/delivery/PlaceForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { placeToValues } from "@/lib/admin/fulfillment-editor";
import { placeAddress, placeMapUrl } from "@/lib/commerce/fulfillment";
import { todayInTexas } from "@/lib/content";
import { fulfillmentHistory, placeEverHadDates, readPickupDates, readPlace } from "@/lib/db/fulfillment-store";
import { readMarkets } from "@/lib/db/market-store";
import { formatEventDate, formatTimeRange } from "@/lib/format";

export const metadata: Metadata = { title: "Pickup place" };

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

export default function PlacePage({ params, searchParams }: PageProps<"/admin/delivery/places/[id]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Pickup place" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Place params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function Place({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/delivery/places/[id]">["params"];
  searchParams: PageProps<"/admin/delivery/places/[id]">["searchParams"];
}) {
  await requireAdmin();
  const { id } = await params;
  const { created, updated, deletedDate } = await searchParams;
  const db = getAdminDatabase();
  const place = readPlace(db, id);
  if (!place) notFound();
  const today = todayInTexas();
  const dates = readPickupDates(db, id);
  const upcoming = dates.filter((d) => d.date >= today);
  const past = dates.filter((d) => d.date < today).reverse();
  // Pickups added together share a reason and time: one line each.
  const history = fulfillmentHistory(db, id, 200)
    .filter((r, i, all) => i === 0 || !(r.reason === all[i - 1].reason && r.changedAt === all[i - 1].changedAt && r.changedBy === all[i - 1].changedBy))
    .slice(0, 30);
  const markets = readMarkets(db).map((m) => ({ value: m.id, label: m.name }));
  const notice =
    created === "1"
      ? "Place added. Now add its pickup dates below."
      : typeof updated === "string"
        ? `Saved the pickup on ${updated}.`
        : typeof deletedDate === "string"
          ? `Deleted the pickup on ${deletedDate}.`
          : null;

  const rows = (list: typeof dates, caption: string) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-cream/20">
            <th scope="col" className="py-3 pr-4">Date</th>
            <th scope="col" className="py-3 pr-4">Time</th>
            <th scope="col" className="py-3 pr-4">Status</th>
            <th scope="col" className="py-3">Note</th>
          </tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <tr key={d.id} className="border-b border-cream/10 align-top">
              <th scope="row" className="py-3 pr-4 font-semibold">
                <Link href={`/admin/delivery/places/${id}/pickups/${d.id}`} className={link}>
                  {formatEventDate(d.date)}
                </Link>
              </th>
              <td className="py-3 pr-4">{formatTimeRange(d.startTime, d.endTime)}</td>
              <td className={`py-3 pr-4 ${d.status === "cancelled" ? "text-red-soft" : ""}`}>{d.status === "cancelled" ? "Cancelled" : "On"}</td>
              <td className="py-3 text-cream/75">{d.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="grid gap-14 lg:grid-cols-12">
      <div className="space-y-10 lg:col-span-8">
        <p>
          <Link href="/admin/delivery" className={link}>
            Delivery and pickup
          </Link>
        </p>
        <h2 className="font-display text-display">{place.name}</h2>
        <p className="text-cream/75">
          {placeAddress(place)} ·{" "}
          <a href={placeMapUrl(place)} className={link} target="_blank" rel="noopener">
            Open in Maps
          </a>
        </p>
        {notice && (
          <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
            {notice}
          </p>
        )}

        <section aria-labelledby="pickups-title" className="space-y-6">
          <h2 id="pickups-title" className="font-serif text-title">
            Upcoming pickups
          </h2>
          {upcoming.length === 0 ? (
            <p className="text-cream/75">No upcoming pickups.</p>
          ) : (
            <>
              {place.status === "draft" && (
                <p role="note" className="border-l-2 border-red bg-navy-soft px-5 py-4 text-sm">
                  This place is hidden, so these pickups aren’t offered.
                </p>
              )}
              {rows(upcoming, `Upcoming pickups at ${place.name}`)}
              <p className="text-sm text-cream/75">Choose a date to change, cancel or delete it.</p>
            </>
          )}
        </section>

        <section aria-labelledby="add-title" className="space-y-6 border border-gold/50 bg-navy-soft p-6">
          <h2 id="add-title" className="font-serif text-title">
            Add pickups
          </h2>
          <p className="text-sm text-cream/75">Orders for a pickup close at your order deadline the day before.</p>
          <PickupDateForm placeId={id} initial={{ status: "scheduled", repeatWeeks: "1" }} />
        </section>

        <section aria-labelledby="details-title" className="space-y-6">
          <h2 id="details-title" className="font-serif text-title">
            Place details
          </h2>
          <PlaceForm id={id} initial={placeToValues(place)} markets={markets} />
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-title" className="space-y-4">
            <details>
              <summary className="cursor-pointer font-serif text-title" id="past-title">
                Past pickups ({past.length})
              </summary>
              <div className="mt-4">{rows(past, `Past pickups at ${place.name}`)}</div>
            </details>
          </section>
        )}

        <section aria-labelledby="history-title" className="space-y-4">
          <h2 id="history-title" className="font-serif text-title">
            History
          </h2>
          <ol className="space-y-3 text-sm">
            {history.map((r) => (
              <li key={r.id} className="border-l-2 border-cream/20 pl-4">
                <p>{r.reason}</p>
                <p className="text-cream/75">
                  {when(r.changedAt)}, {r.changedBy.replace(/^admin:/, "")}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {!placeEverHadDates(db, id) && (
          <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
            <h2 id="delete-title" className="font-serif text-title">
              Delete
            </h2>
            <ConfirmDelete kind="place" id={id} statement={`Delete ${place.name}. Its history is kept.`} />
          </section>
        )}
      </div>
    </div>
  );
}
