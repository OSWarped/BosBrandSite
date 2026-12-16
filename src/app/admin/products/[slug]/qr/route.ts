import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { currentAdmin, getAdminDatabase } from "@/lib/admin/auth";
import { notPrintableReason, qrLink, qrPng, qrSvg } from "@/lib/admin/qr";
import { readProduct } from "@/lib/db/product-store";

/**
 * Downloads a product's live QR code for printing: ?format=svg or png.
 * Admin only (behind the /admin network check in src/proxy.ts and a
 * session), and only once SITE_URL is the real https:// domain, because a
 * printed jar can't be updated.
 */
const refuse = (status: number, message: string) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: RouteContext<"/admin/products/[slug]/qr">) {
  if (!features.admin) return refuse(404, "Not found");
  if (!(await currentAdmin())) return refuse(401, "Sign in to download QR codes.");
  const { slug } = await params;
  const code = readProduct(getAdminDatabase(), slug)?.qrCode;
  if (!code) return refuse(404, "This product has no live QR code.");
  const { siteUrl } = getEnv();
  const reason = notPrintableReason(siteUrl);
  if (reason) return refuse(409, `${reason} Set the public https:// address before printing QR codes.`);

  const format = new URL(request.url).searchParams.get("format");
  const link = qrLink(siteUrl, code);
  const download = (body: BodyInit, type: string, ext: string) =>
    new Response(body, {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `attachment; filename="bos-qr-${code}.${ext}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  if (format === "svg") return download(await qrSvg(link), "image/svg+xml; charset=utf-8", "svg");
  if (format === "png") return download(new Uint8Array(await qrPng(link)), "image/png", "png");
  return refuse(400, "Choose format=svg or format=png.");
}
