import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { getEnv } from "@/config/env";
import { mediaFile, mediaName } from "@/lib/media/media";

/**
 * Shared assets for generated social images (opengraph-image.tsx files).
 * Asset loading is cached ("use cache") so the images prerender at build time. The renderer accepts TTF/OTF fonts only,
 * so the brand fonts are kept as TTF in src/assets/fonts (SIL OFL, see OFL.txt).
 * Logos are always the supplied SVG files and are never set in type.
 */

export const OG_SIZE = { width: 1200, height: 630 };

export const colors = {
  navy: "#071628",
  cream: "#FFF0CC",
  paper: "#FFF8E7",
  red: "#D81019",
  gold: "#C99A48",
  almond: "#BD8654",
  inkMuted: "#3D4A5A",
};

const root = process.cwd();
const font = async (file: string) => {
  const b = await readFile(join(root, "src/assets/fonts", file));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

export async function ogFonts() {
  "use cache";
  cacheLife("max");
  const [display, text, italic] = await Promise.all([
    font("LibreCaslonDisplay-Regular.ttf"),
    font("LibreCaslonText.ttf"),
    font("LibreCaslonText-Italic.ttf"),
  ]);
  return [
    { name: "Caslon Display", data: display, weight: 400 as const, style: "normal" as const },
    { name: "Caslon", data: text, weight: 400 as const, style: "normal" as const },
    { name: "Caslon", data: italic, weight: 400 as const, style: "italic" as const },
  ];
}

/**
 * A file from public/ as a data URI, e.g. "/branding/08_Master_Wordmark_Cream.svg",
 * or a photo uploaded in /admin ("/media/<name>", from UPLOADS_PATH).
 * Media names never change content, so caching for good is safe.
 */
export async function publicDataUri(path: string): Promise<string> {
  "use cache";
  cacheLife("max");
  const name = mediaName(path);
  const uploads = getEnv().UPLOADS_PATH;
  const media = name && uploads ? mediaFile(uploads, name) : null;
  if (name && !media) throw new Error(`Uploaded photo ${path} can't be read: UPLOADS_PATH is not set`);
  const buffer = await readFile(media ? media.path : join(root, "public", path));
  if (path.endsWith(".svg")) return `data:image/svg+xml;base64,${buffer.toString("base64")}`;

  // Photos are large; shrink them first when sharp (installed with Next.js) is available.
  try {
    const sharp = (await import("sharp")).default;
    const small = await sharp(buffer).resize({ height: 1000, withoutEnlargement: true }).png().toBuffer();
    return `data:image/png;base64,${small.toString("base64")}`;
  } catch {
    const type = /\.jpe?g$/i.test(path) ? "image/jpeg" : "image/png";
    return `data:${type};base64,${buffer.toString("base64")}`;
  }
}
