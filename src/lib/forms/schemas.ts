import { z } from "zod";
import { inquiryCategories } from "@/content/contact";

/** Strip control characters (incl. CR/LF, which could inject email headers) from single-line fields. */
const singleLine = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim())
    .pipe(z.string().max(max, `Please keep this under ${max} characters.`));

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Please enter a valid email address.").max(254));

export const contactSchema = z.object({
  name: singleLine(120).pipe(z.string().min(1, "Please tell us your name.")),
  email,
  category: z.enum(inquiryCategories.map((c) => c.value) as [string, ...string[]], {
    error: "Please choose a topic.",
  }),
  organization: singleLine(160).optional().default(""),
  message: z
    .string()
    .trim()
    .min(10, "Please include a little more detail (at least 10 characters).")
    .max(5000, "Please keep your message under 5,000 characters."),
});
export type ContactInput = z.infer<typeof contactSchema>;

export const newsletterSchema = z.object({ email });

/** Private customer feedback (never published). */
export const feedbackTopics = [
  { value: "general", label: "General feedback" },
  { value: "flavor", label: "Flavor suggestion" },
  { value: "quality", label: "Product quality concern" },
  { value: "packaging", label: "Packaging concern" },
  { value: "food-safety", label: "Possible food safety issue (illness, foreign object, spoilage)" },
] as const;

export const feedbackSchema = z.object({
  /** A product slug, or "other"; checked against the published products by the action. */
  product: singleLine(80).pipe(z.string().min(1, "Please choose a product.")),
  batch: singleLine(40).optional().default(""),
  rating: z.enum(["", "1", "2", "3", "4", "5"], { error: "Please choose a rating from 1 to 5." }).optional().default(""),
  topic: z.enum(feedbackTopics.map((t) => t.value) as [string, ...string[]], { error: "Please choose a topic." }),
  message: z
    .string()
    .trim()
    .min(10, "Please include a little more detail (at least 10 characters).")
    .max(5000, "Please keep your message under 5,000 characters."),
  name: singleLine(120).optional().default(""),
  email: z.union([z.literal(""), email]).optional().default(""),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;
export type NewsletterInput = z.infer<typeof newsletterSchema>;

/** Shape returned to forms by server actions. */
export type FormState<Fields extends string = string> = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Partial<Record<Fields, string>>;
  /** Echoed back on validation errors so the user doesn't lose their input. */
  values?: Partial<Record<Fields, string>>;
};

export const initialFormState: FormState = { status: "idle" };

/** First error message per field. */
export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
