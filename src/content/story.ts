import type { z } from "zod";
import { pending, verified } from "./helpers";
import type { storySection } from "./schema";

/**
 * Our Story content. Verified sections use only facts Bo’s has supplied.
 * Family history, names, quotes and milestones remain pending until written
 * or approved by the family — never invent them.
 */
export const story = [
  {
    id: "beginnings",
    heading: "It started in a family kitchen",
    body: verified([
      "Bo’s began in 2026 in a family kitchen in Fulshear, Texas, with a simple goal: a delicious mixed nut butter made from thoughtfully selected ingredients and a straightforward recipe.",
      "The result is The Original, a blend of almonds, cashews, macadamias and coconut.",
    ]),
  },
  {
    id: "meet-bo",
    heading: "Meet Bo",
    body: verified([
      "The company is named after our family’s dapple dachshund, Bo, who serves as its official mascot.",
      "Our tagline, Short on Ingredients. Long on Flavor., describes how we make our nut butter, and it’s a playful nod to Bo’s own famously long-and-low proportions.",
    ]),
    image: {
      kind: "placeholder",
      label: "Bo, the dapple dachshund",
      needed: "Photograph of Bo (the actual dog)",
      aspect: "portrait",
    },
  },
  {
    id: "the-family",
    heading: "The family behind the jar",
    body: pending("To be written by the family: who you are, and why you started Bo’s"),
    image: {
      kind: "placeholder",
      label: "The family",
      needed: "Family or kitchen photograph (optional)",
      aspect: "landscape",
    },
  },
  {
    id: "developing-the-recipe",
    heading: "Developing The Original",
    body: pending("To be written by the family: how the recipe came together"),
  },
  {
    id: "whats-next",
    heading: "What’s next",
    body: verified([
      "We’re starting close to home, introducing Bo’s at local farmers markets. Over time, we hope to bring our nut butters to more people, online and on store shelves, and to add new flavors along the way.",
    ]),
    image: {
      kind: "placeholder",
      label: "Farmers market booth",
      needed: "Branded farmers market booth photograph",
      aspect: "landscape",
    },
  },
] satisfies z.input<typeof storySection>[];
