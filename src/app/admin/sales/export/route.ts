import { features } from "@/config/features";
import { currentAdmin, getAdminDatabase } from "@/lib/admin/auth";
import { salesCsv } from "@/lib/admin/sales-editor";
import { todayInTexas } from "@/lib/content";
import { orderSales } from "@/lib/db/order-store";
import { readSalesEntries } from "@/lib/db/sales-store";

/**
 * Downloads a year of the sales log and orders as CSV (?year=2027). Admin only: behind
 * the /admin network check in src/proxy.ts and a session.
 */
const refuse = (status: number, message: string) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  if (!features.admin) return refuse(404, "Not found");
  if (!(await currentAdmin())) return refuse(401, "Sign in to download the sales log.");
  const param = new URL(request.url).searchParams.get("year") ?? todayInTexas().slice(0, 4);
  if (!/^\d{4}$/.test(param)) return refuse(400, "Choose a year, e.g. year=2027.");
  const year = Number(param);
  // A byte order mark, so Excel reads the file as UTF-8 (Bo’s has a curly apostrophe).
  const db = getAdminDatabase();
  return new Response(`﻿${salesCsv(readSalesEntries(db, year), orderSales(db, year))}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bos-sales-${year}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
