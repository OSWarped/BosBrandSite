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
