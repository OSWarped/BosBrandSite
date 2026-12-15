"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { changeProductPhoto } from "@/app/admin/products/actions";
import { buttonClass } from "@/components/ui/primitives";
import type { ImageAsset } from "@/content/schema";

const ACCEPT = "image/jpeg,image/png,image/webp";
const link = "underline decoration-gold underline-offset-4 hover:text-gold disabled:opacity-60";

type Message = { error: boolean; text: string } | null;

/**
 * The product's photos on the draft: upload, describe, reorder, replace,
 * remove. Uploads go to /admin/media (a route handler with its own size
 * limit); the rest are Server Actions. Nothing goes live until published.
 */
export function PhotoManager({ slug, images, uploadsEnabled }: { slug: string; images: ImageAsset[]; uploadsEnabled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<Message>(null);

  async function upload(form: HTMLFormElement, replace?: number) {
    const data = new FormData(form);
    data.set("slug", slug);
    if (replace !== undefined) data.set("replace", String(replace));
    const response = await fetch("/admin/media", { method: "POST", body: data }).catch(() => null);
    const result = (await response?.json().catch(() => null)) as { ok: boolean; error?: string } | null;
    if (!result?.ok) {
      setMessage({ error: true, text: result?.error ?? "The upload failed. Check the connection and try again." });
      return;
    }
    form.reset();
    setMessage({ error: false, text: replace === undefined ? "Photo added to the draft." : "Photo replaced in the draft." });
    router.refresh();
  }

  const submitUpload = (replace?: number) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(() => upload(form, replace));
  };

  const change = (c: Parameters<typeof changeProductPhoto>[1], done: string) =>
    startTransition(async () => {
      const result = await changeProductPhoto(slug, c);
      setMessage(result.error ? { error: true, text: result.error } : { error: false, text: done });
    });

  return (
    <div className="space-y-6">
      {message && (
        <p role={message.error ? "alert" : "status"} className={message.error ? "font-semibold text-red-soft" : "font-semibold text-cream"}>
          {message.text}
        </p>
      )}

      <ol className="space-y-4">
        {images.map((image, i) => (
          <li key={image.kind === "image" ? image.src : `placeholder-${i}`}>
            <fieldset className="grid gap-4 border border-cream/15 bg-navy-soft p-4 sm:grid-cols-[8rem_1fr]">
              <legend className="px-2 font-semibold text-cream">
                Photo {i + 1}
                {i === 0 && " (main)"}
              </legend>
              {image.kind === "image" ? (
                <>
                  <Image src={image.src} alt="" width={image.width} height={image.height} sizes="8rem" className="h-auto w-32 border border-cream/10" />
                  <div className="space-y-3">
                    <form
                      className="space-y-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        change({ op: "alt", index: i, alt: String(new FormData(e.currentTarget).get("alt") ?? "") }, "Description saved in the draft.");
                      }}
                    >
                      <label htmlFor={`alt-${i}`} className="label-caps text-[0.75rem]">
                        Description (alt text)
                      </label>
                      <textarea id={`alt-${i}`} name="alt" defaultValue={image.alt} rows={2} maxLength={250} className="block w-full border border-cream/40 bg-navy px-3 py-2" />
                      <button type="submit" disabled={pending} className={link}>
                        Save description
                      </button>
                    </form>
                    <div className="flex flex-wrap gap-4 text-sm">
                      <button type="button" disabled={pending || i === 0} className={link} onClick={() => change({ op: "move", index: i, by: -1 }, "Photo moved.")}>
                        Move up
                      </button>
                      <button
                        type="button"
                        disabled={pending || i === images.length - 1}
                        className={link}
                        onClick={() => change({ op: "move", index: i, by: 1 }, "Photo moved.")}
                      >
                        Move down
                      </button>
                      <button type="button" disabled={pending} className={link} onClick={() => change({ op: "remove", index: i }, "Photo removed from the draft.")}>
                        Remove
                      </button>
                    </div>
                    {uploadsEnabled && (
                      <form className="flex flex-wrap items-end gap-3 text-sm" onSubmit={submitUpload(i)}>
                        <input type="hidden" name="alt" value={image.alt} />
                        <label className="flex flex-col gap-1">
                          <span className="label-caps text-[0.75rem]">Replace with</span>
                          <input type="file" name="file" accept={ACCEPT} required />
                        </label>
                        <button type="submit" disabled={pending} className={link}>
                          Upload replacement
                        </button>
                      </form>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-sm text-cream/75 sm:col-span-2">Placeholder: “{image.label}”. Upload a photo to replace it.</p>
              )}
            </fieldset>
          </li>
        ))}
      </ol>

      {uploadsEnabled ? (
        <form onSubmit={submitUpload()} className="space-y-4 border border-cream/15 bg-navy-soft p-6">
          <p className="font-semibold text-cream">Add a photo</p>
          <div>
            <label htmlFor="photo-file" className="label-caps text-[0.75rem]">
              Photo
            </label>
            <input id="photo-file" type="file" name="file" accept={ACCEPT} required className="mt-2 block" aria-describedby="photo-file-hint" />
            <p id="photo-file-hint" className="mt-2 text-sm text-cream/75">
              JPEG, PNG or WebP, up to 9 MB. Location and other hidden data are removed.
            </p>
          </div>
          <div>
            <label htmlFor="photo-alt" className="label-caps text-[0.75rem]">
              Description (alt text)
            </label>
            <textarea
              id="photo-alt"
              name="alt"
              required
              rows={2}
              maxLength={250}
              aria-describedby="photo-alt-hint"
              className="mt-2 block w-full border border-cream/40 bg-navy px-3 py-2"
            />
            <p id="photo-alt-hint" className="mt-2 text-sm text-cream/75">
              What the photo shows, for people who can’t see it, e.g. “A 4 oz jar of The Original with a gold lid”.
            </p>
          </div>
          <button type="submit" disabled={pending} className={buttonClass("secondary")}>
            {pending ? "Uploading…" : "Upload photo"}
          </button>
        </form>
      ) : (
        <p className="text-sm text-cream/75">Uploads are switched off on this server (UPLOADS_PATH isn’t set).</p>
      )}
    </div>
  );
}
