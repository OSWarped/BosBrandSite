import { z } from "zod";
import { type Market, type MarketEvent, market as marketSchema, marketEvent as eventSchema } from "../../content/schema";
import type { DB } from "./database";

/**
 * Farmers markets and their dates in the database (migration 5). Every
 * document is validated with the same Zod schemas as src/content/markets.ts,
 * on the way in and on the way out. Every change is recorded in the
 * append-only market_revisions table.
 */

export type Change = { changedBy: string; reason: string; at: string };

const parse = <T>(schema: z.ZodType<T>, what: string, id: string, document: string): T => {
  const parsed = schema.safeParse(JSON.parse(document));
  if (!parsed.success) throw new Error(`${what} "${id}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/** All markets, hidden ones included, by name. */
export function readMarkets(db: DB): Market[] {
  const rows = db.prepare("SELECT id, document FROM markets").all() as { id: string; document: string }[];
  return rows.map((r) => parse(marketSchema, "Market", r.id, r.document)).sort((a, b) => a.name.localeCompare(b.name));
}

export function readMarket(db: DB, id: string): Market | null {
  const document = db.prepare("SELECT document FROM markets WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(marketSchema, "Market", id, document);
}

/** All dates (or one market's), soonest first. */
export function readEvents(db: DB, marketId?: string): MarketEvent[] {
  const rows = (
    marketId
      ? db.prepare("SELECT id, document FROM market_events WHERE market_id = ?").all(marketId)
      : db.prepare("SELECT id, document FROM market_events").all()
  ) as { id: string; document: string }[];
  return rows
    .map((r) => parse(eventSchema, "Market date", r.id, r.document))
    .sort((a, b) => (a.date + a.startTime + a.id).localeCompare(b.date + b.startTime + b.id));
}

export function readEvent(db: DB, id: string): MarketEvent | null {
  const document = db.prepare("SELECT document FROM market_events WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(eventSchema, "Market date", id, document);
}

const revise = (db: DB, kind: "market" | "event", id: string, marketId: string, document: string | null, change: Change) =>
  db
    .prepare(
      "INSERT INTO market_revisions (kind, record_id, market_id, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(kind, id, marketId, document, change.at, change.changedBy, change.reason);

/** Adds or replaces a market. Call inside a transaction with any related writes. */
export function writeMarket(db: DB, input: Market, change: Change): void {
  const m = marketSchema.parse(input);
  const document = JSON.stringify(m);
  db.prepare(
    `INSERT INTO markets (id, status, document, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, document = excluded.document, updated_at = excluded.updated_at`,
  ).run(m.id, m.status, document, change.at);
  revise(db, "market", m.id, m.id, document, change);
}

/** Adds or replaces a date. Its market must exist. */
export function writeEvent(db: DB, input: MarketEvent, change: Change): void {
  const e = eventSchema.parse(input);
  const document = JSON.stringify(e);
  db.prepare(
    `INSERT INTO market_events (id, market_id, date, document, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET market_id = excluded.market_id, date = excluded.date,
       document = excluded.document, updated_at = excluded.updated_at`,
  ).run(e.id, e.marketId, e.date, document, change.at);
  revise(db, "event", e.id, e.marketId, document, change);
}

export function removeEvent(db: DB, id: string, change: Change): void {
  const marketId = db.prepare("SELECT market_id FROM market_events WHERE id = ?").pluck().get(id) as string | undefined;
  if (!marketId) throw new Error(`No market date "${id}"`);
  revise(db, "event", id, marketId, null, change);
  db.prepare("DELETE FROM market_events WHERE id = ?").run(id);
}

/** True if the market has, or ever had, a date. */
export function marketEverHadDates(db: DB, marketId: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM market_revisions WHERE market_id = ? AND kind = 'event' LIMIT 1").get(marketId));
}

/** Deletes a market that never had dates. Its history is kept, so its id stays taken. */
export function removeMarket(db: DB, id: string, change: Change): void {
  if (!readMarket(db, id)) throw new Error(`No market "${id}"`);
  if (marketEverHadDates(db, id)) throw new Error("This market has had dates, so it can’t be deleted. Hide it instead.");
  revise(db, "market", id, id, null, change);
  db.prepare("DELETE FROM markets WHERE id = ?").run(id);
}

/** True if the id is or was used by a market or date. */
export const idTaken = (db: DB, id: string) =>
  Boolean(db.prepare("SELECT 1 FROM market_revisions WHERE record_id = ? LIMIT 1").get(id));

export type MarketRevision = { id: number; kind: "market" | "event"; recordId: string; changedAt: string; changedBy: string; reason: string };

/** A market's history (the market and its dates), newest first. */
export function marketHistory(db: DB, marketId: string, limit = 50): MarketRevision[] {
  return db
    .prepare(
      `SELECT id, kind, record_id AS recordId, changed_at AS changedAt, changed_by AS changedBy, reason
       FROM market_revisions WHERE market_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(marketId, limit) as MarketRevision[];
}

/**
 * Copies markets and dates from src/content/markets.ts into an empty
 * database (the database is the master copy after that). Does nothing if
 * any market is already there.
 */
export function importMarkets(
  db: DB,
  markets: unknown[],
  events: unknown[],
  change: Change,
): { imported: boolean; markets: number; events: number } {
  const ms = z.array(marketSchema).parse(markets);
  const es = z.array(eventSchema).parse(events);
  return db.transaction(() => {
    const existing = db.prepare("SELECT COUNT(*) FROM markets").pluck().get() as number;
    if (existing > 0) return { imported: false, markets: 0, events: 0 };
    for (const m of ms) writeMarket(db, m, change);
    for (const e of es) writeEvent(db, e, change);
    return { imported: true, markets: ms.length, events: es.length };
  })();
}
