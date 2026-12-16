import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Container, buttonClass } from "@/components/ui/primitives";
import { getEnv } from "@/config/env";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { todayInTexas } from "@/lib/content";
import { readEvents, readMarkets } from "@/lib/db/market-store";
import { formatEventDate } from "@/lib/format";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage({ searchParams }: PageProps<"/admin/markets">) {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Markets" />
      <Container className="py-12">
        <Suspense fallback={<p className="text-cream/75">Loading…</p>}>
          <MarketList searchParams={searchParams} />
        </Suspense>
      </Container>
    </>
  );
}

const link = "underline decoration-gold underline-offset-4 hover:text-gold";

async function MarketList({ searchParams }: { searchParams: PageProps<"/admin/markets">["searchParams"] }) {
  await requireAdmin();
  const { deleted } = await searchParams;
  const db = getAdminDatabase();
  const markets = readMarkets(db);
  const today = todayInTexas();
  const upcoming = readEvents(db).filter((e) => e.date >= today);
  const fromFiles = getEnv().PRODUCT_SOURCE !== "database";

  return (
    <div className="space-y-8">
      <p>
        <Link href="/admin" className={link}>
          Products
        </Link>
      </p>
      {typeof deleted === "string" && (
        <p role="status" className="border-l-2 border-gold bg-navy-soft px-5 py-4">
          Deleted {deleted.slice(0, 80)}. Its history is kept.
        </p>
      )}
      {fromFiles && (
        <p role="note" className="border-l-2 border-gold bg-navy-soft px-5 py-4 text-sm text-cream/75">
          The public site reads markets from <code>src/content/markets.ts</code> (PRODUCT_SOURCE=files). This list shows the
          database.
        </p>
      )}
      <p className="text-cream/75">Markets and their dates appear on Find Us as soon as they’re saved.</p>
      <p>
        <Link href="/admin/markets/new" className={buttonClass("primary")}>
          New market
        </Link>
      </p>
      {markets.length === 0 ? (
        <p className="text-cream/75">No markets yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
            <caption className="sr-only">Markets</caption>
            <thead>
              <tr className="border-b border-cream/20">
                <th scope="col" className="py-3 pr-4">Market</th>
                <th scope="col" className="py-3 pr-4">On Find Us</th>
                <th scope="col" className="py-3 pr-4">Next date</th>
                <th scope="col" className="py-3">Upcoming dates</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => {
                const dates = upcoming.filter((e) => e.marketId === m.id);
                const next = dates.find((e) => e.status !== "cancelled");
                return (
                  <tr key={m.id} className="border-b border-cream/10 align-top">
                    <th scope="row" className="py-3 pr-4 font-semibold text-cream">
                      <Link href={`/admin/markets/${m.id}`} className={link}>
                        {m.name}
                      </Link>
                      <span className="block font-normal text-cream/75">
                        {m.address.city}, {m.address.state}
                      </span>
                    </th>
                    <td className="py-3 pr-4">{m.status === "published" ? "Shown" : "Hidden"}</td>
                    <td className="py-3 pr-4">{next ? formatEventDate(next.date) : "None"}</td>
                    <td className="py-3">{dates.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
