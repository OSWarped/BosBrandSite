import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmDelete } from "@/components/admin/markets/ConfirmDelete";
import { DateForm } from "@/components/admin/markets/DateForm";
import { MarketForm } from "@/components/admin/markets/MarketForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container } from "@/components/ui/primitives";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { marketToValues } from "@/lib/admin/market-editor";
import { todayInTexas } from "@/lib/content";
import { marketEverHadDates, marketHistory, readEvents, readMarket } from "@/lib/db/market-store";
import { formatEventDate, formatTimeRange } from "@/lib/format";

export const metadata: Metadata = { title: "Edit market" };

const link = "underline decoration-gold underline-offset-4 hover:text-gold";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));
const STATUS = { scheduled: "Scheduled", tentative: "Tentative", cancelled: "Cancelled" } as const;

export default function EditMarketPage({ params, searchParams }: PageProps<"/admin/markets/[id]">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Edit market" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <Editor params={params} searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/markets/[id]">["params"];
  searchParams: PageProps<"/admin/markets/[id]">["searchParams"];
}) {
  await requireAdmin();
  const { id } = await params;
  const { created, updated, deletedDate } = await searchParams;
  const db = getAdminDatabase();
  const market = readMarket(db, id);
  if (!market) notFound();
  const today = todayInTexas();
  const events = readEvents(db, id);
  const upcoming = events.filter((e) => e.date >= today);
  const past = events.filter((e) => e.date < today).reverse();
  // Dates added together share a reason and time: one line each.
  const history = marketHistory(db, id, 200)
    .filter((r, i, all) => i === 0 || !(r.reason === all[i - 1].reason && r.changedAt === all[i - 1].changedAt && r.changedBy === all[i - 1].changedBy))
    .slice(0, 30);
  const deletable = !marketEverHadDates(db, id);
  const notice =
    created === "1"
      ? "Market added. Now add its dates below."
      : typeof updated === "string"
        ? `Saved the date ${updated}.`
        : typeof deletedDate === "string"
          ? `Deleted the date ${deletedDate}.`
          : null;

  const dateRows = (list: typeof events, caption: string) => (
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
          {list.map((e) => (
            <tr key={e.id} className="border-b border-cream/10 align-top">
              <th scope="row" className="py-3 pr-4 font-semibold">
                <Link href={`/admin/markets/${id}/dates/${e.id}`} className={link}>
                  {formatEventDate(e.date)}
                </Link>
              </th>
              <td className="py-3 pr-4">{formatTimeRange(e.startTime, e.endTime)}</td>
              <td className={`py-3 pr-4 ${e.status === "cancelled" ? "text-red-soft" : ""}`}>{STATUS[e.status]}</td>
              <td className="py-3 text-cream/75">{e.note}</td>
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
          <Link href="/admin/markets" className={link}>
            All markets
          </Link>
        </p>
        <h2 className="font-display text-display">{market.name}</h2>
        {notice && (
          <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
            {notice}
          </p>
        )}

        <section aria-labelledby="dates-title" className="space-y-6">
          <h2 id="dates-title" className="font-serif text-title">
            Upcoming dates
          </h2>
          {upcoming.length === 0 ? (
            <p className="text-cream/75">No upcoming dates.</p>
          ) : (
            <>
              {market.status === "draft" && (
                <p role="note" className="border-l-2 border-red bg-navy-soft px-5 py-4 text-sm">
                  This market is hidden, so these dates aren’t on Find Us.
                </p>
              )}
              {dateRows(upcoming, `Upcoming dates at ${market.name}`)}
              <p className="text-sm text-cream/75">Choose a date to change, cancel or delete it.</p>
            </>
          )}
        </section>

        <section aria-labelledby="add-title" className="space-y-6 border border-gold/50 bg-navy-soft p-6">
          <h2 id="add-title" className="font-serif text-title">
            Add dates
          </h2>
          <DateForm marketId={id} initial={{ status: "scheduled", repeatWeeks: "1" }} />
        </section>

        <section aria-labelledby="details-title" className="space-y-6">
          <h2 id="details-title" className="font-serif text-title">
            Market details
          </h2>
          <MarketForm id={id} initial={marketToValues(market)} />
        </section>
      </div>

      <aside className="space-y-10 lg:col-span-4">
        {past.length > 0 && (
          <section aria-labelledby="past-title" className="space-y-4">
            <h2 id="past-title" className="font-serif text-title">
              Past dates
            </h2>
            <details>
              <summary className="cursor-pointer text-sm">
                {past.length} past date{past.length === 1 ? "" : "s"} (no longer on Find Us)
              </summary>
              <div className="mt-4">{dateRows(past, `Past dates at ${market.name}`)}</div>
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

        {deletable && (
          <section aria-labelledby="delete-title" className="space-y-4 border border-cream/30 p-6">
            <h2 id="delete-title" className="font-serif text-title">
              Delete
            </h2>
            <p className="text-sm text-cream/75">This market has never had dates, so it can be deleted.</p>
            <ConfirmDelete kind="market" id={id} statement={`Delete ${market.name}. Its history is kept.`} />
          </section>
        )}
      </aside>
    </div>
  );
}
