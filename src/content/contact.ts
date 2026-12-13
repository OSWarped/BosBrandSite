/** Contact form inquiry categories (from the brand brief). */
export const inquiryCategories = [
  { value: "general", label: "General inquiries" },
  { value: "product", label: "Product questions" },
  { value: "farmers-markets", label: "Farmers markets" },
  { value: "wholesale", label: "Wholesale opportunities" },
  { value: "retail", label: "Retail partnerships" },
  { value: "support", label: "Customer support" },
] as const;

export type InquiryCategory = (typeof inquiryCategories)[number]["value"];
