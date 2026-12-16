import { randomBytes } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { DB } from "../db/database";

/**
 * Photos uploaded in /admin.
 *
 * Every upload is decoded and saved fresh: turned upright, resized to at
 * most MAX_EDGE pixels and re-encoded with all metadata removed (phone
 * photos often carry the GPS location they were taken at). The bytes that
 * were uploaded are never stored or served, which also rules out files
 * disguised as images. The type is decided by decoding the contents, never
 * by the file name or the browser's say-so.
 *
 * Files live in <UPLOADS_PATH>/media under random names and are served by
 * src/app/media/[name]/route.ts as /media/<name>. Relative imports only:
 * the command-line tool (scripts/db.ts) uses this too.
 */

/** Uploads are capped below the proxy's 10 MB body buffer (see src/proxy.ts). */
export const MAX_UPLOAD_BYTES = 9 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
export const MAX_EDGE = 3000;

export const MEDIA_URL_PREFIX = "/media/";
const NAME = /^[a-f0-9]{32}\.(jpg|webp)$/;
export const CONTENT_TYPES = { jpg: "image/jpeg", webp: "image/webp" } as const;

export class UploadError extends Error {}

export type ProcessedImage = { data: Buffer; extension: "jpg" | "webp"; width: number; height: number };

/**
 * Checks and re-processes an upload. JPEG stays JPEG; PNG and WebP become
 * WebP (keeping transparency). Throws UploadError with a plain message.
 */
export async function processUpload(input: Buffer, options: { maxPixels?: number } = {}): Promise<ProcessedImage> {
  if (input.length === 0) throw new UploadError("The file is empty.");
  if (input.length > MAX_UPLOAD_BYTES) throw new UploadError("The photo is larger than 9 MB. Export a smaller copy and try again.");
  const maxPixels = options.maxPixels ?? MAX_PIXELS;

  let format: string | undefined;
  let width = 0;
  let height = 0;
  try {
    ({ format, width = 0, height = 0 } = await sharp(input, { limitInputPixels: false }).metadata());
  } catch {
    throw new UploadError("That file isn’t a photo this site can use. Upload a JPEG, PNG or WebP image.");
  }
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    throw new UploadError(
      format === "heif"
        ? "HEIC photos aren’t supported. Upload a JPEG (on iPhone: Settings, Camera, Formats, Most Compatible)."
        : "That file isn’t a photo this site can use. Upload a JPEG, PNG or WebP image.",
    );
  }
  if (width * height > maxPixels) {
    throw new UploadError(`The photo is too large (${width} × ${height} pixels). Keep it under ${Math.round(maxPixels / 1e6)} megapixels.`);
  }

  try {
    // sharp writes no metadata unless asked (withMetadata/keepExif), so EXIF, GPS and XMP are dropped.
    const pipeline = sharp(input, { limitInputPixels: maxPixels, failOn: "error" })
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb");
    const extension = format === "jpeg" ? "jpg" : "webp";
    const { data, info } = await (extension === "jpg" ? pipeline.jpeg({ quality: 88, mozjpeg: true }) : pipeline.webp({ quality: 88 })).toBuffer({
      resolveWithObject: true,
    });
    return { data, extension, width: info.width, height: info.height };
  } catch {
    throw new UploadError("That photo couldn’t be read. It may be damaged; try exporting it again.");
  }
}

const mediaDir = (uploadsPath: string) => join(uploadsPath, "media");

/** Saves a processed image under a new random name. Returns its public URL path, e.g. /media/ab12….jpg. */
export async function saveMedia(uploadsPath: string, image: ProcessedImage): Promise<string> {
  const name = `${randomBytes(16).toString("hex")}.${image.extension}`;
  await mkdir(mediaDir(uploadsPath), { recursive: true });
  await writeFile(join(mediaDir(uploadsPath), name), image.data, { flag: "wx", mode: 0o640 });
  return `${MEDIA_URL_PREFIX}${name}`;
}

/** The file for a /media name, or null if the name isn't one this site creates. Never leaves the media folder. */
export function mediaFile(uploadsPath: string, name: string): { path: string; contentType: string } | null {
  const match = NAME.exec(name);
  if (!match) return null;
  return { path: join(mediaDir(uploadsPath), name), contentType: CONTENT_TYPES[match[1] as keyof typeof CONTENT_TYPES] };
}

/** The name in a /media URL path, or null. */
export const mediaName = (src: string) => (src.startsWith(MEDIA_URL_PREFIX) && NAME.test(src.slice(MEDIA_URL_PREFIX.length)) ? src.slice(MEDIA_URL_PREFIX.length) : null);

/**
 * Media files nothing refers to: not a live product, a draft, or any past
 * version in the history (which "Restore as draft" may bring back).
 */
export async function unusedMedia(db: DB, uploadsPath: string): Promise<string[]> {
  let files: string[];
  try {
    files = (await readdir(mediaDir(uploadsPath))).filter((f) => NAME.test(f));
  } catch {
    return [];
  }
  const documents = db
    .prepare(
      `SELECT document FROM products UNION ALL SELECT document FROM product_drafts UNION ALL SELECT document FROM product_revisions
       UNION ALL SELECT document FROM recipes UNION ALL SELECT document FROM recipe_revisions WHERE document IS NOT NULL
       UNION ALL SELECT document FROM markets UNION ALL SELECT document FROM market_revisions WHERE document IS NOT NULL`,
    )
    .pluck()
    .all() as string[];
  const used = new Set<string>();
  for (const document of documents) {
    for (const match of document.matchAll(/\/media\/([a-f0-9]{32}\.(?:jpg|webp))/g)) used.add(match[1]);
  }
  return files.filter((f) => !used.has(f)).sort();
}
