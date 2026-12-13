import { notFound } from "next/navigation";
import { LegalPage, legalMetadata } from "@/components/layout/LegalPage";
import { features } from "@/config/features";
import { shippingAndReturns } from "@/content/legal";

export const metadata = legalMetadata(shippingAndReturns, "Shipping, local pickup and returns for Bo’s online orders.", "/shipping-returns");

/** Only exists once online ordering is enabled. */
export default function ShippingReturnsPage() {
  if (!features.commerce) notFound();
  return <LegalPage doc={shippingAndReturns} />;
}
