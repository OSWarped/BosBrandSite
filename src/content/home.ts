/**
 * Homepage copy. Deliberately short: the page shows the product, how to
 * enjoy it and where Bo’s came from, and leaves details to their own pages.
 * The story is Blake’s own wording; don’t embellish it.
 */
export const home = {
  hero: {
    headline: { first: "Short on Ingredients.", second: "Long on Flavor." },
    primaryCta: { label: "Explore Our Butters", href: "/products" },
    secondaryCta: { label: "Find Us Locally", href: "/find-us" },
  },

  /** Only shown once there's more than one product to choose from. */
  showcase: {
    title: "Find Your Favorite.",
  },

  enjoy: {
    title: "Blend It. Snack It. Bake It.",
    line: "It goes well beyond toast.",
    cta: { label: "Explore Recipes", href: "/recipes" },
  },

  story: {
    title: "It started with a craving.",
    paragraphs: [
      "When my favorite nut butter disappeared from shelves, I took it upon myself to make something to replace it. What started in our family kitchen became something we loved enough to share.",
      "And that’s how Bo’s was born.",
      "Named after our family’s little dachshund and proudly made in Fulshear, Texas.",
    ],
    signature: "Blake, Founder of Bo’s",
    cta: { label: "Our Story", href: "/our-story" },
  },
} as const;
