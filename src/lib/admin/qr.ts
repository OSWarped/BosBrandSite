import QRCode from "qrcode";
import type { Product } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import { readProduct } from "@/lib/db/product-store";
import { getDraft, saveDraft } from "./product-editor";

/**
 * QR codes printed on jars. Each product can be given one short code, which
 * makes the permanent link /p/<code> (see src/proxy.ts). The code goes into
 * the draft and takes effect when the product is published. Once live it
 * can never change or be removed (publishProblems refuses), and no other
 * product can ever have it: the check below covers live products and every
 * past version of every product, deleted ones included.
 *
 * Images point to SITE_URL, so they're only offered for printing once that
 * is the real https:// domain: a printed jar can't be updated.
 */

const CODE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_QR_CODE_LENGTH = 40;

/** Why `code` can't be given to product `slug`, or null if it can. */
export function qrCodeProblem(db: DB, slug: string, code: string): string | null {
  if (!code) return "Enter a code, e.g. honey-cinnamon.";
  if (!CODE.test(code) || code.length > MAX_QR_CODE_LENGTH) {
    return `Use lowercase letters, numbers and single dashes (${MAX_QR_CODE_LENGTH} characters at most).`;
  }
  const owner = db.prepare("SELECT slug FROM product_qr_codes WHERE code = ?").pluck().get(code) as string | undefined;
  if (owner && owner !== slug) return "Another product already has this QR code.";
  const past = db
    .prepare("SELECT 1 FROM product_revisions WHERE json_extract(document, '$.qrCode') = ? AND slug <> ? LIMIT 1")
    .get(code, slug);
  if (past) return "This QR code was used by another product before, and jars may still carry it. Choose another.";
  return null;
}

export type SetQrResult = { ok: true } | { ok: false; error: string };

/**
 * Puts a QR code in the product's draft (creating one if needed). Refused
 * once the live product has a code. Before that, the draft's code can be
 * changed freely: nothing printed points to it yet.
 */
export function setQrCode(db: DB, slug: string, input: string, options: { username: string; now?: Date }): SetQrResult {
  const code = input.trim().toLowerCase();
  return db.transaction((): SetQrResult => {
    const live = readProduct(db, slug);
    if (!live) return { ok: false, error: "There is no such product." };
    if (live.qrCode) return { ok: false, error: `This product’s QR code is ${live.qrCode}, and it can’t be changed.` };
    const problem = qrCodeProblem(db, slug, code);
    if (problem) return { ok: false, error: problem };
    const current: Product = getDraft(db, slug)?.product ?? live;
    if (current.qrCode !== code) saveDraft(db, { ...current, qrCode: code }, options);
    return { ok: true };
  })();
}

/** The link a product's QR code holds. */
export const qrLink = (siteUrl: URL, code: string) => new URL(`/p/${code}`, siteUrl).toString();

/**
 * Why codes pointing to `siteUrl` mustn't be printed yet, or null when they
 * can be: an https:// address with a real domain name (not an IP address,
 * localhost or a .local name).
 */
export function notPrintableReason(siteUrl: URL): string | null {
  const host = siteUrl.hostname;
  const local =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".lan") ||
    host.endsWith(".home.arpa") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.startsWith("[") ||
    !host.includes(".");
  if (local) return `The site’s address is ${siteUrl.origin}, which only works on the home network.`;
  if (siteUrl.protocol !== "https:") return `The site’s address is ${siteUrl.origin}, which isn’t secure (https).`;
  return null;
}

// Dark on white with the standard four-module border; level Q survives a smudge or a small scuff.
const options = { errorCorrectionLevel: "Q", margin: 4, color: { dark: "#000000", light: "#ffffff" } } as const;

/** The QR code as an SVG document (sharp at any size, for print). */
export const qrSvg = (link: string) => QRCode.toString(link, { ...options, type: "svg" });

/** The QR code as a PNG, `width` pixels square. */
export const qrPng = (link: string, width = 2400) => QRCode.toBuffer(link, { ...options, type: "png", width });
