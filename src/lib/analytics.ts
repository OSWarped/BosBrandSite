/**
 * Client-side custom events, sent to whichever analytics service is loaded
 * (see components/analytics/Analytics.tsx). Does nothing when none is.
 *
 * Never pass personal data (names, emails, message text) as event props.
 */
export type AnalyticsEvent =
  | { name: "newsletter_signup"; props: { placement: "section" | "footer" } }
  | { name: "contact_submitted"; props: { category: string } }
  | { name: "add_to_bag"; props: { sku: string } };

type Props = Record<string, string>;

declare global {
  interface Window {
    plausible?: (event: string, options?: { props?: Props }) => void;
    gtag?: (command: "event", event: string, params?: Props) => void;
    va?: (command: "event", payload: { name: string; data?: Props }) => void;
  }
}

export function trackEvent({ name, props }: AnalyticsEvent): void {
  if (typeof window === "undefined") return;
  try {
    window.plausible?.(name, { props });
    window.gtag?.("event", name, props);
    window.va?.("event", { name, data: props });
  } catch {
    // Analytics must never break the page.
  }
}
