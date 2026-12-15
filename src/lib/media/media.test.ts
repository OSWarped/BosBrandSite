// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { products as productFiles } from "@/content/products";
import { migrate, openDatabase } from "../db/database";
import { importProducts } from "../db/product-store";
import { MAX_UPLOAD_BYTES, UploadError, mediaFile, mediaName, processUpload, saveMedia, unusedMedia } from "./media";

const photo = (width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg") =>
  sharp({ create: { width, height, channels: 3, background: { r: 201, g: 154, b: 72 } } })
    [format]()
    .toBuffer();

describe("processing uploads", () => {
  it("keeps JPEG as JPEG, turns PNG and WebP into WebP, and records the size", async () => {
    expect(await processUpload(await photo(40, 30))).toMatchObject({ extension: "jpg", width: 40, height: 30 });
    expect(await processUpload(await photo(40, 30, "png"))).toMatchObject({ extension: "webp", width: 40, height: 30 });
    expect(await processUpload(await photo(40, 30, "webp"))).toMatchObject({ extension: "webp" });
  });

  it("removes location and other metadata", async () => {
    const tagged = await sharp(await photo(40, 30))
      .withExif({
        IFD0: { Make: "PhoneCo", Model: "Phone 1", Copyright: "Someone" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "29/1 41/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "95/1 53/1 0/1" },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined();
    const result = await processUpload(tagged);
    const meta = await sharp(result.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(result.data.includes(Buffer.from("PhoneCo"))).toBe(false);
  });

  it("turns photos upright using their orientation tag", async () => {
    const sideways = await sharp(await photo(40, 30)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await processUpload(sideways)).toMatchObject({ width: 30, height: 40 });
  });

  it("shrinks very large photos to 3000 pixels on the long edge", async () => {
    const big = await photo(4000, 1000);
    expect(await processUpload(big)).toMatchObject({ width: 3000, height: 750 });
  });

  it("judges files by their contents, not their names", async () => {
    await expect(processUpload(Buffer.from("<?php echo 'hi'; ?>"))).rejects.toThrow(UploadError);
    await expect(processUpload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).rejects.toThrow(
      /JPEG, PNG or WebP/,
    );
    const gif = await sharp(await photo(10, 10)).gif().toBuffer();
    await expect(processUpload(gif)).rejects.toThrow(/JPEG, PNG or WebP/);
    const jpeg = await photo(40, 30);
    await expect(processUpload(jpeg.subarray(0, 200))).rejects.toThrow(UploadError);
  });

  it("enforces the size and pixel limits", async () => {
    await expect(processUpload(Buffer.alloc(0))).rejects.toThrow(/empty/);
    await expect(processUpload(Buffer.alloc(MAX_UPLOAD_BYTES + 1))).rejects.toThrow(/9 MB/);
    await expect(processUpload(await photo(20, 20), { maxPixels: 100 })).rejects.toThrow(/too large \(20 × 20/);
  });
});

describe("storing and finding media", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "bos-media-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("saves under a random name and finds the file again", async () => {
    const image = await processUpload(await photo(40, 30));
    const src = await saveMedia(dir, image);
    expect(src).toMatch(/^\/media\/[a-f0-9]{32}\.jpg$/);
    const file = mediaFile(dir, mediaName(src)!)!;
    expect(file.contentType).toBe("image/jpeg");
    expect(readFileSync(file.path)).toEqual(image.data);
    expect(await saveMedia(dir, image)).not.toBe(src);
  });

  it("refuses names it didn't create, so paths can't leave the media folder", () => {
    for (const bad of ["../../etc/passwd", "..%2f..%2fdata.sqlite", "a.jpg", `${"a".repeat(32)}.svg`, `${"A".repeat(32)}.jpg`, ""]) {
      expect(mediaFile(dir, bad), bad).toBeNull();
    }
    expect(mediaName("/images/products/the-original-4oz.png")).toBeNull();
  });

  it("lists files nothing refers to, including past versions", async () => {
    const db = openDatabase(":memory:", { create: true });
    migrate(db);
    const image = await processUpload(await photo(40, 30));
    const [live, old, unused] = [await saveMedia(dir, image), await saveMedia(dir, image), await saveMedia(dir, image)];
    const original = productFiles[0];
    const withPhoto = (src: string) => ({ ...original, images: [{ kind: "image" as const, src, alt: "Jar", width: 40, height: 30 }] });
    importProducts(db, [withPhoto(old), ...productFiles.slice(1)], { changedBy: "t", reason: "t" });
    importProducts(db, [withPhoto(live), ...productFiles.slice(1)], { replace: true, changedBy: "t", reason: "t" });
    writeFileSync(join(dir, "media", "notes.txt"), "not media");
    expect(await unusedMedia(db, dir)).toEqual([mediaName(unused)]);
  });
});
