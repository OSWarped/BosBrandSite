import type { z } from "zod";
import { pending } from "./helpers";
import type { siteSettings } from "./schema";

/**
 * Business-wide settings. Contact details and social accounts stay pending
 * until Bo’s supplies them — the site never invents handles or addresses.
 */
export const site = {
  name: "Bo’s",
  legalName: pending("Exact registered LLC name not yet supplied"),
  tagline: "Short on Ingredients. Long on Flavor.",
  foundedYear: 2026,
  location: { city: "Fulshear", state: "TX", region: "Texas" },
  contact: {
    email: pending("Business email address not yet supplied"),
    phone: pending("Business phone not yet supplied (optional)"),
    mailingAddress: pending("Business mailing address not yet supplied (optional)"),
  },
  social: pending("Social media accounts not yet supplied"),
  announcements: [
    {
      id: "made-in-texas",
      message: "Made in Texas. Find us at local farmers markets.",
      href: "/find-us",
      active: true,
    },
  ],
} satisfies z.input<typeof siteSettings>;
