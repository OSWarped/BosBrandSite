"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { changeRecipePhoto } from "@/app/admin/recipes/actions";
import { buttonClass } from "@/components/ui/primitives";
import type { ImageAsset } from "@/content/schema";

const ACCEPT = "image/jpeg,image/png,image/webp";
const link = "underline decoration-gold underline-offset-4 hover:text-gold disabled:opacity-60";

/** The recipe's one photo: upload (or replace), describe, remove. Changes go live at once. */
export function RecipePhoto({ slug, image, uploadsEnabled }: { slug: string; image: ImageAsset; uploadsEnabled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const upload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const data = new FormData(form);
      data.set("recipe", slug);
      const response = await fetch("/admin/media", { method: "POST", body: data }).catch(() => null);
      const result = (await response?.json().catch(() => null)) as { ok: boolean; error?: string } | null;
      if (!result?.ok) {
        setMessage({ error: true, text: result?.error ?? "The upload failed. Check the connection and try again." });
        return;
      }
      form.reset();
      setMessage({ error: false, text: "Photo saved. The recipe page shows it within a few seconds." });
      router.refresh();
    });
  };

  const change = (alt: string | null, done: string) =>
    startTransition(async () => {
      const result = await changeRecipePhoto(slug, alt);
      setMessage(result.error ? { error: true, text: result.error } : { error: false, text: done });
    });

  return (
    <div className="space-y-6">
      {message && (
        <p role={message.error ? "alert" : "status"} className={message.error ? "font-semibold text-red-soft" : "font-semibold text-cream"}>
          {message.text}
        </p>
      )}
      {image.kind === "image" ? (
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Image src={image.src} alt="" width={image.width} height={image.height} sizes="10rem" className="h-auto w-40 border border-cream/10" />
          <div className="space-y-3">
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                change(String(new FormData(e.currentTarget).get("alt") ?? ""), "Description saved.");
              }}
            >
              <label htmlFor="recipe-photo-alt-current" className="label-caps text-[0.75rem]">
                Description (alt text)
              </label>
              <textarea
                id="recipe-photo-alt-current"
                name="alt"
                defaultValue={image.alt}
                rows={2}
                maxLength={250}
                className="block w-full border border-cream/40 bg-navy px-3 py-2"
              />
              <button type="submit" disabled={pending} className={link}>
                Save description
              </button>
            </form>
            <button type="button" disabled={pending} className={`${link} text-sm`} onClick={() => change(null, "Photo removed.")}>
              Remove photo
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-cream/75">No photo yet: the site shows a labelled placeholder. Google’s recipe cards need a photo.</p>
      )}
      {uploadsEnabled ? (
        <form onSubmit={upload} className="space-y-4 border border-cream/15 bg-navy-soft p-6">
          <p className="font-semibold text-cream">{image.kind === "image" ? "Replace the photo" : "Add a photo"}</p>
          <div>
            <label htmlFor="recipe-photo-file" className="label-caps text-[0.75rem]">
              Photo
            </label>
            <input id="recipe-photo-file" type="file" name="file" accept={ACCEPT} required className="mt-2 block" aria-describedby="recipe-photo-file-hint" />
            <p id="recipe-photo-file-hint" className="mt-2 text-sm text-cream/75">
              JPEG, PNG or WebP, up to 9 MB. Location and other hidden data are removed.
            </p>
          </div>
          <div>
            <label htmlFor="recipe-photo-alt" className="label-caps text-[0.75rem]">
              Description (alt text)
            </label>
            <textarea id="recipe-photo-alt" name="alt" required rows={2} maxLength={250} className="mt-2 block w-full border border-cream/40 bg-navy px-3 py-2" />
          </div>
          <button type="submit" disabled={pending} className={buttonClass("secondary")}>
            {pending ? "Uploading…" : "Upload photo"}
          </button>
        </form>
      ) : (
        <p className="text-sm text-cream/75">Photo uploads are switched off on this server (UPLOADS_PATH isn’t set).</p>
      )}
    </div>
  );
}
