import Image from "next/image";
import type { ImageAsset } from "@/content/schema";
import { cx } from "./primitives";

const ASPECT = {
  square: "aspect-square",
  portrait: "aspect-[4/5]",
  landscape: "aspect-[4/3]",
  wide: "aspect-[16/9]",
} as const;

const isDev = process.env.NODE_ENV === "development";

/**
 * Clearly identified temporary placeholder for photography that hasn't been
 * supplied yet. In development it also shows what asset is needed.
 */
export function PlaceholderMedia({
  label,
  needed,
  aspect = "landscape",
  className,
}: {
  label: string;
  needed?: string;
  aspect?: keyof typeof ASPECT;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`Placeholder image: ${label}. Photography coming soon.`}
      className={cx(
        ASPECT[aspect],
        "relative flex flex-col items-center justify-center gap-2 overflow-hidden border border-dashed border-almond/70 bg-cream-deep p-6 text-center text-navy",
        "bg-[repeating-linear-gradient(135deg,transparent_0_14px,rgb(201_154_72/0.12)_14px_15px)]",
        className,
      )}
    >
      <span aria-hidden="true" className="label-caps text-[0.6875rem] text-navy/70">
        Placeholder · Photography coming soon
      </span>
      <span aria-hidden="true" className="font-serif text-lg">
        {label}
      </span>
      {isDev && needed && (
        <span aria-hidden="true" className="mt-2 max-w-xs text-xs text-navy/70">
          Needed: {needed}
        </span>
      )}
    </div>
  );
}

type MediaProps = {
  asset: ImageAsset;
  sizes: string;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
};

/** Renders a supplied image, or a labelled placeholder when the asset is pending. */
export function Media({ asset, sizes, className, imageClassName, priority }: MediaProps) {
  if (asset.kind === "placeholder") {
    return <PlaceholderMedia label={asset.label} needed={asset.needed} aspect={asset.aspect} className={className} />;
  }
  return (
    <div className={className}>
      <Image
        src={asset.src}
        alt={asset.alt}
        width={asset.width}
        height={asset.height}
        sizes={sizes}
        priority={priority}
        className={cx("h-auto w-full", imageClassName)}
      />
    </div>
  );
}
