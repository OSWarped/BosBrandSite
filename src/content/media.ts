import type { z } from "zod";
import type { imageAsset } from "./schema";

/**
 * Shared brand photography. Replace each placeholder with
 * { kind: "image", src, alt, width, height } once the photo is supplied
 * (put the file under public/images/).
 */
export const media = {
  boPortrait: {
    kind: "placeholder",
    label: "Bo, the dapple dachshund",
    needed: "Photograph of Bo (the actual dog), portrait orientation",
    aspect: "portrait",
  },
  marketBooth: {
    kind: "placeholder",
    label: "Bo’s farmers market booth",
    needed: "Branded farmers market booth photograph, landscape orientation",
    aspect: "landscape",
  },
  family: {
    kind: "placeholder",
    label: "The family",
    needed: "Family or kitchen photograph (optional)",
    aspect: "landscape",
  },
} satisfies Record<string, z.input<typeof imageAsset>>;
