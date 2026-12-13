import { notFound } from "next/navigation";
import { LegalPage, legalMetadata } from "@/components/layout/LegalPage";
import { features } from "@/config/features";
import { refundPolicy } from "@/content/legal";

export const metadata = legalMetadata(refundPolicy, "Refunds and replacements for Bo’s online orders.", "/refunds");

/** Only exists once online ordering is enabled. */
export default function RefundsPage() {
  if (!features.commerce) notFound();
  return <LegalPage doc={refundPolicy} />;
}
