import { LegalPage, legalMetadata } from "@/components/layout/LegalPage";
import { privacyPolicy } from "@/content/legal";

export const metadata = legalMetadata(privacyPolicy, "How Bo’s collects, uses and protects information on this website.", "/privacy");

export default function PrivacyPage() {
  return <LegalPage doc={privacyPolicy} />;
}
