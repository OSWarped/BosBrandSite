/**
 * Homepage copy. Headline, supporting copy, CTAs, philosophy themes and the
 * newsletter heading come directly from the brand brief. Edit freely.
 */
export const home = {
  hero: {
    eyebrow: "The Original Mixed Nut Butter",
    headline: { first: "Short on Ingredients.", second: "Long on Flavor." },
    supporting:
      "A thoughtfully crafted blend of almonds, cashews, macadamias and coconut. Rich in flavor, simple by design.",
    primaryCta: { label: "Meet The Original", href: "/products/the-original" },
    secondaryCta: { label: "Find Us Locally", href: "/find-us" },
  },

  ingredients: {
    eyebrow: "What’s in the jar",
    title: "Four signature ingredients. One distinctive blend.",
    lede: "Almonds, cashews, macadamias and coconut: the ingredients featured on every jar of The Original.",
    /** Shown while the complete ingredient statement is pending. */
    completeListPending:
      "These are the featured ingredients. The complete ingredient list will be published here once our final recipe is confirmed.",
  },

  product: {
    eyebrow: "Our flagship",
  },

  philosophy: {
    eyebrow: "What we believe",
    title: "Simple by design.",
    themes: [
      {
        title: "Simple Ingredients",
        body: "Thoughtfully selected ingredients without unnecessary complications.",
      },
      {
        title: "Exceptional Flavor",
        body: "A distinctive blend created for people who appreciate great-tasting food.",
      },
      {
        title: "Family Crafted",
        body: "A small business built around quality, care and a passion for what we make.",
      },
    ],
  },

  meetBo: {
    eyebrow: "The name on the jar",
    title: "Meet Bo.",
    paragraphs: [
      "Bo’s is named after our family’s dapple dachshund, Bo, who serves as the company’s official mascot.",
      "Our tagline, “Short on Ingredients. Long on Flavor.”, does double duty: it describes how we make our nut butter, and it’s a playful nod to Bo’s own long-and-low proportions.",
    ],
    cta: { label: "Read our story", href: "/our-story" },
  },

  recipes: {
    eyebrow: "In the kitchen",
    title: "Ways to enjoy The Original.",
    lede: "Smoothies, bowls and simple ideas, with more recipes on the way.",
    cta: { label: "All recipes", href: "/recipes" },
  },

  markets: {
    eyebrow: "Find us locally",
    title: "Come say hello at the market.",
    lede: "Bo’s is starting close to home, at local farmers markets.",
    noEvents:
      "We’re lining up our first farmers markets now. Dates and locations will be posted here as soon as they’re confirmed.",
    cta: { label: "Find Us", href: "/find-us" },
  },

  newsletter: {
    heading: "Good Things Are Spreading.",
    lede: "Join the Bo’s email list to hear about:",
    interests: [
      "New flavor announcements",
      "Farmers market dates",
      "Recipe inspiration",
      "Product availability",
      "Company updates",
    ],
  },
} as const;
