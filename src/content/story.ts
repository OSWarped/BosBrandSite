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
      "The best smoothie I’ve ever had was made with one particular nut butter. Its flavor was like nothing else I’d found, and for years it went into every smoothie I made.",
      "Then the company that made it went out of business, and that flavor went with it.",
    ]),
  },
  {
    id: "tasting-and-testing",
    heading: "Tasting and testing",
    body: verified([
      "I wasn’t ready to give it up. So I started making my own, tasting and testing batch after batch until I found the combination that brought that flavor back. My smoothies were good again.",
      "The recipe stayed simple. If you’d rather keep additives out of what you eat, it was made with you in mind.",
    ]),
  },
  {
    id: "giving-it-a-go",
    heading: "Giving it a go",
    body: verified([
      "Friends and family tasted it and kept asking for more. I was hesitant to turn something from our own kitchen into a business, but they kept insisting, so we decided to give it a go.",
      "Bo’s began in 2026 in Fulshear, Texas. We make it because we love it, and we’d love for you to taste it too.",
    ]),
  },
  {
    id: "meet-bo",
    heading: "Meet Bo",
    body: verified([
      "Bo is our dapple dachshund and the pride and joy of our family. He’s named after former Ole Miss quarterback Bo Wallace, and he’s the face on every jar.",
      "Our tagline does double duty. “Short on Ingredients. Long on Flavor.” describes our nut butter, and it’s also a nod to Bo’s own long-and-low proportions.",
    ]),
    image: media.bo,
  },
  {
    id: "whats-next",
    heading: "What’s next",
    body: verified([
      "We’re starting close to home, at local farmers markets. If people love it as much as we do, we hope to bring Bo’s to more places, and maybe a new flavor or two along the way.",
    ]),
    image: media.marketBooth,
  },
] satisfies z.input<typeof storySection>[];
