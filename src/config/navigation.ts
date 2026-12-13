export type NavItem = { label: string; href: string };

/** Primary navigation, in display order. */
export const primaryNav: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "Our Products", href: "/products" },
  { label: "Our Story", href: "/our-story" },
  { label: "Recipes", href: "/recipes" },
  { label: "Find Us", href: "/find-us" },
  { label: "Contact", href: "/contact" },
];

/** Footer link groups. Commerce-only links are added at render time when enabled. */
export const footerNav: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Explore",
    items: [
      { label: "Our Products", href: "/products" },
      { label: "Recipes", href: "/recipes" },
      { label: "Our Story", href: "/our-story" },
    ],
  },
  {
    heading: "Help",
    items: [
      { label: "Find Us", href: "/find-us" },
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "/contact" },
    ],
  },
];

export const legalNav: NavItem[] = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms & Conditions", href: "/terms" },
];

/** Only shown when commerce is enabled. */
export const commerceLegalNav: NavItem[] = [
  { label: "Delivery & Pickup", href: "/delivery" },
  { label: "Refund Policy", href: "/refunds" },
];
