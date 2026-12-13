import { LegalPage, legalMetadata } from "@/components/layout/LegalPage";
import { termsAndConditions } from "@/content/legal";

export const metadata = legalMetadata(termsAndConditions, "Terms and conditions for using the Bo’s website.", "/terms");

export default function TermsPage() {
  return <LegalPage doc={termsAndConditions} />;
}
