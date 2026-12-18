import "server-only";
import { getEnv } from "@/config/env";
import { getAppDatabase } from "@/lib/db/app-database";
import { ordersSalesCents } from "@/lib/db/order-store";
import { salesLogCents } from "@/lib/db/sales-store";
import { offWebsiteSalesCents } from "./revenue";

/**
 * This year's sales away from the website, in cents, for the sales limit:
 * the sales log and orders taken in /admin/orders whenever the site has a
 * database (DATABASE_PATH), plus
 * OTHER_SALES_YTD if set. Throws SalesLimitError if they can't be confirmed.
 */
export function otherSalesThisYear(year: number): number {
  const env = getEnv();
  return offWebsiteSalesCents({
    year,
    otherSales: env.OTHER_SALES_YTD,
    log: env.DATABASE_PATH
      ? (y) => {
          const db = getAppDatabase();
          return salesLogCents(db, y) + ordersSalesCents(db, y);
        }
      : null,
  });
}
