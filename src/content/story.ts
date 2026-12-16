import type { z } from "zod";
import { verified } from "./helpers";
import { media } from "./media";
import type { storySection } from "./schema";

/**
 * Our Story content, from Blake’s own account (2026-12-15). Use only facts
 * the family has supplied; mark anything new pending until they approve it.
 * Don’t name the company whose nut butter inspired The Original.
 */
export const story = [
  {
    id: "the-smoothie",
    heading: "It started with a smoothie",
    body: verified([
      "The best smoothie I’ve ever had was made with one particular nut butter. I used it for years, until the company that made it went out of business.",
      "So I started making my own, tasting and testing until that flavor was back. The recipe stayed simple, for anyone who’d rather skip the additives.",
    ]),
  },
  {
    id: "giving-it-a-go",
    heading: "Giving it a go",
    body: verified([
      "Friends and family kept asking for more. I was hesitant to make a business of it, but they insisted, so we’re giving it a go, starting at local farmers markets near our home in Fulshear, Texas.",
      "In a smoothie, on a cracker, or straight from the spoon, it’s the best.",
    ]),
  },
  {
    id: "meet-bo",
    heading: "Meet Bo",
    body: verified([
      "Bo is our dapple dachshund, the family’s pride and joy and the face on every jar. He’s named after former Ole Miss quarterback Bo Wallace.",
    ]),
    image: media.bo,
  },
] satisfies z.input<typeof storySection>[];
