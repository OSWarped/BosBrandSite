# Launching online ordering

This is the step-by-step path from "everything is switched off" to taking real orders, and then running them day to day. Do the steps in order. Every setting named here is explained in [Environment](environment.md). After changing a setting on Vercel, **redeploy**: settings only take effect on the next deployment.

## 1. Before you start

These must be done first, and none of them are code:

- **The cottage food items** in [Regulatory compliance](regulatory-compliance.md) (launch criteria) and [Outstanding information](outstanding-information.md) §10:
  - DSHS registration;
  - the owner's food handler certificate;
  - confirmed label information for each product, and its label and safety sign-off;
  - delivery ZIP codes, fee, minimum and days; pickup places and times;
  - the refund policy;
  - sales tax: whether a Texas permit is needed, and whether the product is taxable.
- **Resend:** the sending domain verified, and the inbox for orders chosen (`CONTACT_TO_EMAIL`).
- **Stripe:** the account's business details match the LLC's legal name.

## 2. Rehearse on your computer, in Stripe test mode

Test mode uses pretend cards; no money moves. You need the [Stripe CLI](https://docs.stripe.com/stripe-cli), Stripe's command-line tool.

1. **In the Stripe Dashboard, switch to test mode** and create the product with a one-time USD price.
   - Set the price's **lookup key** to the SKU, e.g. `BOS-ORIGINAL-4OZ`.
   - The amount must match the site's price exactly, or checkout refuses the order.
2. **Choose which content to use.**
   - *Before your details are final:* add `CONTENT_FIXTURES=e2e` to the settings below. This uses the fake "E2E" test content, whose price is **$12.34**, so make the test price $12.34. This switch only works on your computer.
   - *Once they're final:* enter them in `src/content/` (see the [Content guide](content-guide.md)) and leave the switch out.
3. **Forward Stripe's events to your computer:** run `stripe login`, then `stripe listen --forward-to localhost:3000/api/stripe/webhook`. Leave it running. It prints a signing secret starting `whsec_`.
4. **Fill in `.env.local`** (never commit this file):
   ```
   FEATURE_COMMERCE=true
   REGULATORY_CONFIRMED=true
   FEATURE_LOCAL_DELIVERY=true
   FEATURE_LOCAL_PICKUP=true
   STRIPE_SECRET_KEY=sk_test_…          # Dashboard → Developers → API keys (test mode)
   STRIPE_WEBHOOK_SECRET=whsec_…        # printed by stripe listen
   DSHS_REGISTRATION_NUMBER=…
   OTHER_SALES_YTD=2027:0               # this year; not needed with a database (the sales log)
   CONTACT_EMAIL_PROVIDER=log           # order emails print in the terminal
   ```
5. **Start the site:** `npm run build && npm start`, then open http://localhost:3000.
6. **Place orders**, using card `4242 4242 4242 4242`, any future expiry date and any CVC:
   - **A delivery order.** Then check:
     - the confirmation page shows the items and your DSHS number;
     - the terminal shows the order email to you and the confirmation to the customer;
     - in Stripe → Payments, the payment shows the delivery address and the order details (metadata).
   - **A pickup order.**
   - **A ZIP code outside your area.** It must be refused.
   - **A declined card** (`4000 0000 0000 0002`). Stripe should refuse it, and no email should be sent.
7. **Optional: send the emails for real.** Set `CONTACT_EMAIL_PROVIDER=resend`, with its key and addresses, and repeat one order to see the real emails.

## 3. Rehearse on a preview deployment

The test switches from step 2 are refused on Vercel, so the real content must be in place by now.

1. In Vercel → Settings → Environment Variables, add the step 2 settings for the **Preview** environment only, using **test** keys and `CONTACT_EMAIL_PROVIDER=resend`.
2. In Stripe (test mode), add a webhook endpoint (Developers → Webhooks):
   - URL: `https://<preview address>/api/stripe/webhook`;
   - events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.

   Put its signing secret in the Preview settings as `STRIPE_WEBHOOK_SECRET`.
3. If Vercel's Deployment Protection is on, Stripe can't reach the preview. Use Vercel's "Protection Bypass for Automation" token in the webhook URL, or test with protection off.
4. Redeploy, then repeat the orders from step 2 on a phone and on a computer.

## 4. Go live

1. **In Stripe live mode**, repeat the setup:
   - the product and price, with the same lookup key and amount;
   - the webhook endpoint at `https://<your domain>/api/stripe/webhook`, with the same three events;
   - Settings → Emails: turn on receipts for successful payments.
2. **In Vercel, for Production**, set:
   - `STRIPE_SECRET_KEY=sk_live_…` and the live endpoint's `STRIPE_WEBHOOK_SECRET`;
   - `DSHS_REGISTRATION_NUMBER` and `OTHER_SALES_YTD`;
   - `CONTACT_EMAIL_PROVIDER=resend`, with its key and addresses;
   - `FEATURE_LOCAL_DELIVERY` and/or `FEATURE_LOCAL_PICKUP`.

   The site refuses to start in production with a test key, and refuses a live key on previews.
3. **In the content:**
   - the product's `availability: "online"`;
   - legal pages `approved: true` once counsel has reviewed them (Privacy, Terms, Refund Policy).
4. **Switch on last:** `FEATURE_COMMERCE=true` and `REGULATORY_CONFIRMED=true`. Redeploy.
5. **Place one small real order** with your own card. Check the emails and the Stripe payment, deliver it to yourselves, then refund it in the Stripe Dashboard.

## 5. Day to day

- **Each order** arrives by email with everything needed to deliver it or hand it over. Deliver it yourselves (owner, employee or household member), never by carrier or courier. Orders marked **[TEST]** aren't real.
- **Your sales outside the website** (markets, permitted cottage-food-vendor wholesale, other direct sales):
  - on blake-web (with a database), add them in the admin area under **Sales**; nothing to redeploy;
  - without a database, add them to `OTHER_SALES_YTD` regularly, then redeploy, and **on January 1** reset it to the new year (e.g. `2028:0`), or checkout stops.

  Each order email shows the year's total against the configured limit. Before launch and at the start of each year, confirm Texas's applicable inflation-adjusted cottage-food limit and make sure the site uses it. Website totals are cached for 60 seconds, so pause ordering well below the limit; the checkout guard cannot atomically serialize simultaneous purchases at the ceiling.
- **Pausing delivery or pickup:** untick it in the admin area under Delivery and pickup (no redeploy), skip a delivery date, cancel a pickup, or hide a pickup place. Cancelling doesn't tell customers who already ordered: contact them from their order emails. With neither method available, the bag stays visible but checkout is disabled.
- **Feedback** arrives by email. Anything marked **URGENT: food safety** needs your attention straight away.
- **Refunds** are made in the Stripe Dashboard (Payments → the payment → Refund).
- **Discount codes** (if `FEATURE_DISCOUNT_CODES=true`): see [Discount codes](#discount-codes) below.
- **If an order email didn't arrive**, check Stripe → Developers → Webhooks → your endpoint. Failed deliveries are listed there, and Stripe retries them for three days. Every payment is in Stripe either way.

## Discount codes

With `FEATURE_DISCOUNT_CODES=true`, the bag tells shoppers they can enter a code, and Stripe's payment page shows a box for it. Codes are made in the Stripe Dashboard, separately in test mode and live mode:

1. **Product catalog → Coupons → Create coupon:** a percentage or amount off, and how long it lasts.
   - Under **Apply to specific products**, choose your products. Otherwise the coupon also discounts the delivery fee.
   - A coupon that takes the whole order to $0 makes a free order. It is confirmed and emailed like any other order, but there is no payment in Stripe, so Stripe sends no receipt (your confirmation email still goes out).
2. **Add a promotion code** to the coupon: the code customers type (e.g. `MARKET10`). Optional limits include an expiry date, a maximum number of uses, first-time customers only and a minimum order amount.
3. **Test it** in test mode first: place an order with the code and check the confirmation page and both emails.

Good to know:
- Stripe accepts one code per order.
- The delivery minimum is checked on the bag total before any discount.
- Annual-limit tracking counts what customers actually paid, after discounts. Confirm the applicable inflation-adjusted limit for the operating year.
- The order email to Bo’s names the code used.
- To stop accepting a code, archive the promotion code in Stripe; to stop all codes, set `FEATURE_DISCOUNT_CODES=false` and redeploy.
- The terms for codes (expiry, no cash value, what happens to a discount when an order is refunded) are a bracketed placeholder in the Terms until you decide them.

## 6. Switching ordering off

Set `FEATURE_COMMERCE=false` and redeploy. The bag, cart, checkout and ordering pages disappear (404); everything else stays as it was in Phase 1. Payments already taken remain in Stripe for fulfillment or refund.
