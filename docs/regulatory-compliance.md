# Regulatory compliance status

How the website meets the requirements in [website-regulations.md](website-regulations.md) (Texas Cottage Food Law, as amended by SB 541). Checked against the [DSHS Texas Cottage Food Production page](https://www.dshs.texas.gov/retail-food-establishments/texas-cottage-food-production) in December 2026. This is a record of how the site works, not legal advice: confirm the rules with DSHS or Texas A&M AgriLife Extension before taking live orders.

**Legend:**
- ✅ built
- 🟡 built, waiting on information from Bo’s
- ⬜ not built yet
- ➖ not offered yet, and switched off

The requirements and implementation use the approved company name, “Bo’s”.

## What DSHS confirms

| Rule | DSHS wording (summarized) |
| --- | --- |
| Online sales | Allowed when “the operator, an employee, or a household member personally delivers the food to the consumer.” |
| Label information online | Before accepting payment, the operator posts all required labeling information on the website. |
| Disclosure | “THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.” |
| Address | The label carries the address, or the DSHS registration number for registered operators. |
| Limit | $150,000 annual gross income baseline, adjusted annually for inflation under the statute. Confirm the applicable amount for each operating year. |
| Wholesale | Qualifying non-TCS cottage food may be sold to a registered cottage food vendor under the statutory conditions. This is narrower than conventional wholesale distribution. |

Not settled yet:
- The DSHS page doesn't mention net weight or a full ingredient list. The site shows both anyway, as section 5.1 proposes.
- Safe-handling instructions apply only to TCS foods. Online sales are limited to non-TCS products for now.

## Requirements

| § | Requirement | Status | How |
| --- | --- | --- | --- |
| 4.1 | No conventional shipping | ✅ | `FEATURE_SHIPPING` is refused in cottage mode. Stripe never collects a shipping address. There are no carriers, labels or rate calculators. |
| 4.2 | Personal delivery and in-person pickup | 🟡 | Local delivery and pickup at checkout; needs Bo’s settings in the admin area (Delivery and pickup). |
| 4.3 | ZIP codes, fees, minimum, days, pickup places and dates, pausing | 🟡 | Admin area: delivery weekdays and skipped dates, an order deadline the day before, pickup places (public addresses only) and dated pickups. Each can be paused, skipped or cancelled. Everything is enforced on the server. |
| 4.3 | Delivery **radius** | ⬜ | Not built: it needs a geocoding service. The ZIP code list is the enforced area for now. |
| 4.4 | Customer notice | ✅ | Product pages, bag, delivery page and FAQ. Checkout shows the disclosure and links to the label information. |
| 5.1 | Label information before payment | 🟡 | “Label information” section on each product page (no operator address). Linked from the bag. Waiting on confirmed ingredients, allergens and storage. |
| 5.1 | No sale without complete information | ✅ | A product can't be bought until ingredients, allergens, storage, TCS status, recipe version, label approval and safety review are all confirmed. |
| 5.2 | Exact disclosure, before payment | ✅ | Product pages, the checkout form, and next to Stripe's Pay button. |
| 5.3 | Address only after payment, never hard-coded | 🟡 | `DSHS_REGISTRATION_NUMBER` or `OPERATOR_LABEL_ADDRESS` (settings, not code), shown only after payment: on the order confirmation page and in the customer's confirmation email. |
| 6 | Allergens per product, cross-contact, no unsupported claims | 🟡 | Per-product fields, shown prominently. Unconfirmed allergens block online sale. |
| 6 | Allergen history per order | ✅ | Each order records the recipe version of every product. The label content for each version is kept in git history. |
| 7 | Subscriptions | ➖ | Not built; `FEATURE_SUBSCRIPTIONS` does nothing. They would have to use the same delivery checks. |
| 8 | Marketing and health claims | ✅ | No health, diet or “free-from” claims on the site; content rules forbid unverified claims. |
| 9 | Product record fields | ✅ | Product fields added: storage, TCS, recipe version, label and safety review, cross-contact advisory, QR code. Inventory and photos already existed. |
| 10 | Inflation-adjusted annual limit | 🟡 | Checkout currently refuses orders above the $150,000 statutory baseline and refuses everything if the year's sales can't be confirmed. Before launch, confirm that year's inflation-adjusted limit and update the configured/code value. Stripe totals are cached for 60 seconds, so simultaneous checkouts near the cap are not atomically serialized; pause commerce well before the ceiling. |
| 10 | Thresholds at $75k / $100k / $125k / $140k | ✅ | Server-log warnings at checkout; each order email to Bo’s shows the year's total and any threshold reached. |
| 10 | Dashboard, recording sales outside the website | ✅ | The sales log in `/admin/sales`: entries per market day or order, the year's total against the limit, CSV download. Checkout counts it. Without a database, `OTHER_SALES_YTD` by hand. |
| 11 | Wholesale | ➖ | Disabled (`FEATURE_WHOLESALE`). Qualifying non-TCS sales to a registered cottage food vendor may be possible in cottage mode, subject to registration, contractual, labeling, recordkeeping and other applicable requirements. Conventional wholesale distribution remains a commercial-mode concern. |
| 12 | QR codes | ✅ | Permanent `/p/<code>` links (e.g. `/p/original`), plus a feedback link on each product page. Reordering works once online sales open. |
| 13 | Private feedback, food-safety flag | ✅ | [/feedback](../src/app/feedback/page.tsx): product, batch number, rating and topic. Emailed privately; food-safety reports are marked URGENT. |
| 13 | Refund policy | 🟡 | [/refunds](../src/app/refunds/page.tsx) template with every required topic; Bo’s writes the wording. |
| 14 | Batch traceability | ⬜ | Not built; needs a database. Use a production log or spreadsheet for now; feedback asks for the batch number. |
| 15 | Operating modes | ✅ | `REGULATORY_MODE=cottage` (default). Commercial mode needs `COMMERCIAL_LICENSING_CONFIRMED=true` and enables nothing yet. |
| 3 | Accounts, order history, reviews, loyalty | ➖ | Not built. Stripe emails a receipt for each order. Any reviews must be real. |

## Launch acceptance criteria (§16)

- [ ] Every product has complete labeling information. Waiting on Bo’s.
- [ ] Every product has verified allergen declarations. Waiting on Bo’s.
- [x] Required cottage food disclosure is visible before payment.
- [x] Residential address handling: never shown before payment; set by `DSHS_REGISTRATION_NUMBER` / `OPERATOR_LABEL_ADDRESS`.
- [x] Unsupported delivery locations are rejected (on the server).
- [x] Conventional shipping is disabled.
- [x] Subscription fulfillment follows local delivery restrictions (subscriptions are off).
- [ ] Product marketing claims have been reviewed by Bo’s (see [Outstanding information](outstanding-information.md) §9).
- [ ] Annual gross sales monitoring uses the applicable inflation-adjusted limit. Monitoring exists and needs the sales log (or, without a database, `OTHER_SALES_YTD`) kept current, but the present code uses the $150,000 baseline and is not an atomic reservation system for simultaneous checkouts.
- [ ] Refund policy is published (template ready).
- [x] Private customer feedback is operational. It needs `CONTACT_EMAIL_PROVIDER=resend`.
- [x] QR code destinations are functional (`/p/original`).
- [ ] Product safety and storage requirements have been established. Waiting on Bo’s.
- [ ] Regulatory requirements reviewed before production deployment (DSHS / AgriLife).
