# E-commerce roadmap

Bo’s launches **without online sales** (Phase 1). This plan covers adding them (Phase 2) and growing them (Phase 3).

The approach is **Stripe Checkout**, Stripe's hosted payment page. Bo’s already has a Stripe account tied to the LLC's bank account.

## Why hosted Stripe Checkout

- **Card details never touch this site.** Stripe handles PCI compliance, fraud screening, Apple Pay, Google Pay and receipts.
- **Built-in features** cover what Phase 2 needs:
  - Stripe Tax for sales tax;
  - promotion codes;
  - the customer portal for subscriptions.
- **Low maintenance.** There's no checkout form to build or keep accessible, and no payment data to secure.

Alternatives such as Shopify (a full store platform) or embedded Stripe Elements are possible, but need more work or more ongoing cost for a single-product business.

## What's already in place

- **Feature flags with a safety catch:** `FEATURE_COMMERCE` does nothing unless `REGULATORY_CONFIRMED` is also `true` (see [environment.md](environment.md)). The Phase 2 and 3 flags exist and depend on commerce.
- **When commerce is on:**
  - a bag icon appears in the header;
  - the `/cart`, `/delivery` and `/refunds` pages exist;
  - products set to `availability: "online"` show “Add to bag”.
- **Product model:** products already have SKUs, variants, net weight, prices (pending until confirmed), inventory tracking and availability states. When a price is confirmed, the structured data offers it to Google, but only claims “in stock online” while commerce is on.
- **Delivery & Pickup and Refund Policy pages** are ready; the refund wording still needs Bo’s and attorney review.

## Phase 2: direct-to-consumer

### Step 0: prerequisites (business)
Work through **section 10** of [outstanding-information.md](outstanding-information.md):
- regulations;
- sales tax;
- prices;
- local delivery and pickup policy;
- packaging for personal delivery and pickup;
- Stripe account details.

Nothing below goes live until those are done.

### Steps 1–2: catalog and bag ✅ built (Phase 2, stage 1)
- **What can be sold:** the online catalog ([`src/lib/commerce/catalog.ts`](../src/lib/commerce/catalog.ts)) lists a jar size only when all of these hold:
  - commerce is on;
  - the product is published with `availability: "online"`;
  - its price is `verified`.

  Nothing is ever sold at a pending price.
- **Stripe link:** each SKU (e.g. `BOS-ORIGINAL-4OZ`) is also the **lookup key** of its Stripe Price. In Stripe, create the product, add a price, and set that price's lookup key to the SKU. Do this in test mode and in live mode. Price IDs differ between the modes, but the lookup key is the same in both, so the content needs no Stripe IDs. Checkout (stage 2) will refuse to charge if Stripe's amount differs from the site's confirmed price.
- **The bag** lives in the visitor's browser and holds SKUs and quantities only. It has:
  - a count in the header;
  - “Add to bag” on product pages, with a spoken confirmation;
  - a `/cart` page with quantity, remove and subtotal.

  The limits are 12 per item and 20 different items. Prices always come from the server, and checkout re-prices everything server-side.

### Step 3: checkout ✅ built (Phase 2, stage 2)
- **A server action** ([`actions/checkout.ts`](../src/app/actions/checkout.ts)) re-prices the bag on the server and creates a Stripe Checkout Session ([`lib/commerce/checkout.ts`](../src/lib/commerce/checkout.ts)).
  - Each SKU's Stripe Price is found by lookup key. If Stripe's amount differs from the site's confirmed price by even a cent, **checkout is refused** and the mismatch is logged.
  - The shopper picks local delivery or pickup (see stage 2b below). With neither available, the Checkout button stays disabled.
  - `STRIPE_AUTOMATIC_TAX=true` turns on Stripe Tax (set Stripe Tax up first). `FEATURE_DISCOUNT_CODES=true` shows Stripe's promotion-code box.
  - Limited to 10 checkout attempts per visitor per 10 minutes.
- **The visitor is redirected to Stripe**, then back to [`/order/confirmed`](../src/app/order/confirmed/page.tsx). That page shows the items and total for a completed session, empties the bag, and never shows the shopper's name, email or address (the link could be shared). A cancelled checkout returns to the bag unchanged.
- **Keys:** `STRIPE_SECRET_KEY` stays server-only. The site refuses to start with a test key in production or a live key on a preview deployment.

### Stage 2b: Texas Cottage Food Law compliance ✅ built
Requirements: [website-regulations.md](website-regulations.md). Status of each: [Regulatory compliance](regulatory-compliance.md).
- **No shipping.** `REGULATORY_MODE=cottage` (the default) refuses `FEATURE_SHIPPING`. Orders are delivered by Bo’s to listed ZIP codes or picked up in person, as set in the admin area (Delivery and pickup). The delivery address is collected on the site and checked on the server; Stripe never collects one.
- **Label information before payment:** a Label information section on each product page, links from the bag, and the exact disclosure on product pages, at checkout and on Stripe's payment page. Products can't be sold until every label field is confirmed and signed off.
- **Operator identification after payment** (DSHS registration number, or address) on the order page only.
- **Annual sales limit:** checkout currently uses the statutory $150,000 baseline (Stripe website sales plus the sales log in `/admin/sales` and `OTHER_SALES_YTD` if set). Texas law calls for that amount to be adjusted annually for inflation, so the applicable launch-year limit must be confirmed and the code updated before commerce goes live. The current 60-second Stripe-total cache also means this is a conservative operational guard, not an atomic guarantee against simultaneous checkouts at the cap.
- **Records:** each order's metadata stores the delivery or pickup details and the recipe version of each product.
- **Pages:** Delivery & Pickup, Refund Policy (template), private Feedback form, notice in the FAQ, and permanent QR links (`/p/<code>`).

### Step 4: orders and fulfilment ✅ built (Phase 2, stage 3)
- **Webhook route** [`/api/stripe/webhook`](../src/app/api/stripe/webhook/route.ts) verifies Stripe's signature on every request. Setup: [Environment → Order webhook](environment.md#order-webhook).
- **Each paid order emails Bo’s** ([`order-notifications.ts`](../src/lib/commerce/order-notifications.ts)) with:
  - the delivery address, day and phone, or the pickup place and time;
  - customer contact details, items and totals;
  - the recipe version of each product;
  - this year's sales against the configured limit;
  - a link to the payment in Stripe.
- **Each paid order also emails the customer** a confirmation with delivery or pickup details, the producer identification (DSHS number or address) and the cottage food disclosure. Stripe's own receipt can be turned on as well.
- **Delayed payment methods** are announced only once paid; a failed payment emails Bo’s not to fulfill.
- **No duplicates:** each email has an idempotency key, and the payment is marked `bos_notified` once announced. Test-mode orders are marked [TEST].
- **Fulfilment happens from the Stripe dashboard at first:** the delivery address, day or pickup time is on each payment. Track deliveries there or in a simple spreadsheet. No shipping labels or carriers while operating under the Cottage Food Law.

### Step 5: site updates ✅ built (Phase 2, stage 4)
- ✅ **Security policy:** [`security-headers.ts`](../src/config/security-headers.ts) adds `https://checkout.stripe.com` to `form-action` when commerce is on.
- ✅ **Legal templates:** the Privacy Policy covers order and feedback data and Stripe; the Terms have an "Online orders" section; the Refund Policy template covers every required topic. All still need Bo’s and counsel to complete and approve them.
- ✅ **Analytics:** `begin_checkout` and `purchase` events (no personal data).

### Step 6: test, then switch on
- ✅ **Automated purchase rehearsal** against a fake Stripe: `npm run test:e2e:commerce` ([Testing](testing.md)).
- **Rehearse against real Stripe test mode, then on a preview deployment, then switch production on:** follow [Launching online ordering](launch-online-ordering.md).

### Phase 2 options (each behind its flag)
Under the Texas Cottage Food Law every order is still delivered in person by Bo’s or picked up, so each option below has to work with local delivery and pickup ([Regulatory compliance](regulatory-compliance.md)).

| Flag | Status | With Stripe |
| --- | --- | --- |
| `FEATURE_LOCAL_DELIVERY` | ✅ Built (stage 2b) | Personal delivery by Bo’s within the ZIP codes in [`fulfillment.ts`](../src/content/fulfillment.ts). The site collects and checks the address, minimum order and delivery date (on the chosen weekdays, before the deadline the day before; set in /admin/delivery). The fee is charged as its own line item. Stripe doesn't collect a shipping address. |
| `FEATURE_LOCAL_PICKUP` | ✅ Built (stage 2b) | Free pickup at a dated pickup chosen on the site (places and dates in /admin/delivery). The pickup details appear on the Stripe payment page and in the order emails. |
| `FEATURE_SHIPPING` | ⛔ Refused | The site won't start with it on. Conventional shipping isn't allowed under the cottage food law, and it hasn't been built for commercial mode either. |
| `FEATURE_DISCOUNT_CODES` | ✅ Built (stage 5) | Stripe promotion codes (`allow_promotion_codes`), entered on Stripe's payment page. The bag says codes are accepted, the confirmation page and order emails show the discount (the emails name the code), and the sales-limit total counts what was actually paid. Creating codes: [Launching online ordering](launch-online-ordering.md#discount-codes). |
| `FEATURE_BUNDLES` | Not built | A bundle sold as its own Stripe Product (e.g. “3-jar pack”), with its own label information shown before purchase. |
| `FEATURE_GIFT_PACKAGES` | Not built | A gift product, plus a gift message collected at checkout. A gift must still be delivered to an address in the delivery area or picked up. |
| `FEATURE_ACCOUNTS` | Not built | Usually unnecessary. Stripe's customer portal and email receipts cover order history. Revisit with subscriptions. |
| `FEATURE_SUBSCRIPTIONS` | Not built | Stripe Checkout in subscription mode (e.g. a jar every month), plus the Stripe customer portal for skipping or cancelling. Each delivery must still be in person or picked up, and renewals count toward the applicable inflation-adjusted annual limit. |

## Phase 3: expansion

| Flag | Plan |
| --- | --- |
| `FEATURE_STORE_LOCATOR` | The `retailPartners` content already exists. Add a list or map of stockists on Find Us. A map embed needs its domain added to the security policy. |
| `FEATURE_WHOLESALE` | Not built. Current Texas law permits qualifying non-TCS cottage food to be sold to a **registered cottage food vendor** under an applicable contractual arrangement. That narrow cottage-mode path is different from conventional wholesale distribution, which remains reserved for a properly licensed commercial model. Confirm vendor registration, product eligibility, labeling, records and tax treatment before designing either path; see [Regulatory compliance](regulatory-compliance.md). |

## Rough effort

| Piece | Estimate |
| --- | --- |
| Stripe catalog, cart and checkout | 2–3 days |
| Webhook, order email, confirmation page | 1–2 days |
| Delivery, pickup, legal and analytics updates | 1–2 days |
| Testing and launch rehearsal | 1 day |

Subscriptions, bundles and gift packages add about 1–2 days each.

These estimates are for development only. They don't include the business prerequisites in step 0, which usually take the longest.
