import { readFile } from "node:fs/promises";
import { connection } from "next/server";
import { getEnv } from "@/config/env";
import { mediaFile } from "@/lib/media/media";

/**
 * Serves photos uploaded in /admin from UPLOADS_PATH. Only names the site
 * itself created are accepted (random hex, .jpg or .webp), so a request
 * can't reach any other file. Names never change content, so they can be
 * cached for good.
 */
export async function GET(_request: Request, { params }: RouteContext<"/media/[name]">) {
  await connection();
  const uploads = getEnv().UPLOADS_PATH;
  const file = uploads ? mediaFile(uploads, (await params).name) : null;
  if (!file) return new Response("Not found", { status: 404 });
  let data: Buffer;
  try {
    data = await readFile(file.path);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
