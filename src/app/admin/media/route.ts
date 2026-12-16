import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { currentAdmin, getAdminDatabase } from "@/lib/admin/auth";
import { altProblem, editPhotos } from "@/lib/admin/product-editor";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { setRecipePhoto } from "@/lib/admin/recipe-editor";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import { readProduct } from "@/lib/db/product-store";
import { readRecipe } from "@/lib/db/recipe-store";
import { RECIPES_CACHE_TAG } from "@/lib/recipes";
import { MAX_UPLOAD_BYTES, UploadError, processUpload, saveMedia } from "@/lib/media/media";

/**
 * Photo uploads from the admin edit pages (multipart: file, alt, and either
 * slug plus optionally replace=<index> for a product's draft, or recipe=<slug>
 * for a recipe's photo, which goes live at once). A route handler rather than a Server Action,
 * so the larger size limit applies here only. Reachable only through the
 * /admin network check in src/proxy.ts, and only when signed in.
 *
 * Server Actions check that requests come from the site's own pages; a
 * route handler doesn't, so the Origin check is done here (the session
 * cookie is also SameSite=Strict).
 */
const reply = (status: number, body: { ok: boolean; error?: string }) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!features.admin) return new Response("Not found", { status: 404 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(403, { ok: false, error: "Upload from the edit page." });
  const admin = await currentAdmin();
  if (!admin) return reply(401, { ok: false, error: "You’ve been signed out. Sign in again and retry." });
  const uploads = getEnv().UPLOADS_PATH;
  if (!uploads) return reply(503, { ok: false, error: "Uploads are switched off on this server (UPLOADS_PATH isn’t set)." });

  // Refuse before reading: the proxy only buffers 10 MB, and nothing larger is needed.
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0) return reply(411, { ok: false, error: "The upload had no size. Try again." });
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) return reply(413, { ok: false, error: "The photo is larger than 9 MB. Export a smaller copy and try again." });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(400, { ok: false, error: "The upload didn’t arrive complete. Try again." });
  }
  const file = form.get("file");
  const slug = String(form.get("slug") ?? "");
  const alt = String(form.get("alt") ?? "");
  const replaceText = String(form.get("replace") ?? "");
  if (!(file instanceof File) || file.size === 0) return reply(400, { ok: false, error: "Choose a photo to upload." });
  const problem = altProblem(alt);
  if (problem) return reply(400, { ok: false, error: problem });
  const db = getAdminDatabase();
  const recipe = String(form.get("recipe") ?? "");
  if (recipe ? !readRecipe(db, recipe) : !readProduct(db, slug)) {
    return reply(404, { ok: false, error: recipe ? "That recipe doesn’t exist." : "That product doesn’t exist." });
  }

  try {
    const image = await processUpload(Buffer.from(await file.arrayBuffer()));
    const src = await saveMedia(uploads, image);
    if (recipe) {
      setRecipePhoto(db, recipe, { kind: "image", src, alt, width: image.width, height: image.height }, { username: admin.username });
      // Recipes have no drafts: refresh the pages now (updateTag is for Server Actions only).
      revalidateTag(RECIPES_CACHE_TAG, { expire: 0 });
      const host = request.headers.get("host");
      after(() => rebuildPages(host, ["/recipes", `/recipes/${recipe}`]));
      return reply(200, { ok: true });
    }
    editPhotos(
      db,
      slug,
      {
        op: "add",
        image: { kind: "image", src, alt, width: image.width, height: image.height },
        ...(replaceText !== "" && { replace: Number(replaceText) }),
      },
      { username: admin.username },
    );
  } catch (error) {
    if (error instanceof UploadError) return reply(400, { ok: false, error: error.message });
    if (error instanceof Error && !(error as NodeJS.ErrnoException).code) return reply(400, { ok: false, error: error.message });
    console.error("[admin upload] failed:", error);
    return reply(500, { ok: false, error: "The photo couldn’t be saved. Try again; if it keeps failing, check the server log." });
  }
  return reply(200, { ok: true });
}
