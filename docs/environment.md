# Environment variables

Settings are read from the environment. Locally that's `.env.local` (copy [`.env.example`](../.env.example)); in production it's your host's dashboard (see [Deployment](deployment.md)).

- **Every variable is optional.** With none set, the site runs in its safe launch configuration.
- **Settings are checked at startup.** A missing or invalid combination (for example `CONTACT_EMAIL_PROVIDER=resend` without an API key) stops the build with a message naming the variable. The checks live in [`src/config/env.ts`](../src/config/env.ts).
- **Changes need a new build.** On Vercel, redeploy after changing a setting.
- **Secrets stay on the server.** Only names beginning `NEXT_PUBLIC_` are sent to the browser, so never put a key or password in one. `.env.local` is git-ignored; never commit real values.

## Site

| Variable | Default | Purpose |
| --- | --- | --- |
| `SITE_URL` | Vercel's production domain, else `http://localhost:3000` | The public address, e.g. `https://example.com`. Used for canonical links, the sitemap, robots.txt, social images and structured data. **Must be set at build time.** Also turns on the https-only security directive. |
| `BLOCK_INDEXING` | `false` | `true` keeps search engines out (robots.txt disallows everything; pages are noindex). Use it for any staging site. Vercel preview deployments are blocked automatically. |

## Products

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRODUCT_SOURCE` | `files` | Where products come from: `files` (`src/content/products.ts`) or `database`. With `database`, a missing, unmigrated or invalid database makes product pages fail and `/api/health` answer 503; it never falls back to the files. See [Database](database.md). |
| `DATABASE_PATH` | (none) | Absolute path of the SQLite file, e.g. `/srv/bosbrand/data/bosbrand.sqlite`. Required for `PRODUCT_SOURCE=database` and the `npm run db:*` commands. The deploy script runs migrations when it is set. |

## Contact form

| Variable | Default | Purpose |
| --- | --- | --- |
| `CONTACT_EMAIL_PROVIDER` | `none` | `none`: the form is visible but disabled, with a note. `resend`: emails each message via [Resend](https://resend.com). `log`: prints messages to the server console, for local testing only. |
| `RESEND_API_KEY` | none | **Secret.** Required for `resend`. |
| `CONTACT_TO_EMAIL` | none | Required for `resend`. The inbox that receives messages. |
| `CONTACT_FROM_EMAIL` | none | Required for `resend`. A sender on a domain you've verified in Resend, e.g. `Bo’s Website <web@yourdomain.com>`. Replies go to the visitor automatically. |

## Newsletter

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEWSLETTER_PROVIDER` | `none` | `none`: the sign-up says it opens soon and collects nothing. `mailchimp`, `klaviyo`, `kit` or `resend` send sign-ups to that service. `log` prints to the console, for local testing. |
| `NEWSLETTER_API_KEY` | none | **Secret.** Required for any real provider. For Mailchimp, the key ends with its data center (e.g. `-us21`). |
| `NEWSLETTER_LIST_ID` | none | Required for any real provider: Mailchimp audience ID, Klaviyo list ID, Kit form ID or Resend audience ID. |

Mailchimp is set to double opt-in (the subscriber confirms by email).

> The four newsletter connections were written against each service's public API and tested with simulated responses only. Before going live, check the chosen one against the provider's current documentation and send a real test sign-up.

## Spam protection

| Variable | Default | Purpose |
| --- | --- | --- |
| `FORM_RATE_LIMIT` | `5` | Most submissions one visitor can make per form in 10 minutes. |

## Analytics

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_ANALYTICS_PROVIDER` | `none` | `vercel`, `plausible` or `ga4`. Loads only in production builds. |
| `NEXT_PUBLIC_ANALYTICS_ID` | none | Plausible: the site's domain. GA4: the measurement ID (`G-…`). Not needed for Vercel. |

Before turning analytics on:
- **Name the service in the Privacy Policy.**
- **GA4 sets cookies; Plausible and Vercel don't.**
- **For Vercel**, also enable Web Analytics in the project dashboard.

The site's security policy automatically allows only the chosen provider's domains. Besides page views, the site sends these events, with no personal data:
- `newsletter_signup`, with the placement (section or footer);
- `contact_submitted`, with the topic;
- with online ordering on: `add_to_bag` (SKU), `begin_checkout` (delivery or pickup) and `purchase` (order total).

## Feature flags

Anything other than `true` counts as off. All off is Phase 1, the local launch.

| Variable | What it does today |
| --- | --- |
| `FEATURE_COMMERCE` | Turns on the shopping bag, cart, Delivery & Pickup and Refund Policy pages, and “Add to bag” for online products. **Only works together with `REGULATORY_CONFIRMED`.** |
| `REGULATORY_CONFIRMED` | A deliberate second switch. Set it to `true` only once the business has confirmed the food-sales, labeling, tax, fulfillment and annual-limit rules that apply. Without it, commerce stays off whatever the other flags say. |
| `FEATURE_LOCAL_DELIVERY`, `FEATURE_LOCAL_PICKUP` | The ways a shopper can receive an order: personal delivery by Bo’s, or in-person pickup. Each also needs confirmed settings in the admin area (Delivery and pickup), or in [`fulfillment.ts`](../src/content/fulfillment.ts) with `PRODUCT_SOURCE=files`. With neither available, the bag works but checkout stays disabled. |
| `FEATURE_SHIPPING` | **Refused.** Conventional shipping isn't allowed under the Texas Cottage Food Law, so the site won't start with it on. |
| `REGULATORY_MODE` | `cottage` (default): Texas Cottage Food Law rules: local delivery and pickup only, the required disclosure, and the annual sales limit. `commercial` is reserved for licensed commercial production; it also needs `COMMERCIAL_LICENSING_CONFIRMED=true`, and adds nothing yet. |
| `FEATURE_DISCOUNT_CODES` | Shows Stripe's promotion-code box at checkout and a note in the bag. Codes are created in the Stripe Dashboard: see [Discount codes](launch-online-ordering.md#discount-codes). |
| `FEATURE_ACCOUNTS`, `FEATURE_BUNDLES`, `FEATURE_SUBSCRIPTIONS`, `FEATURE_GIFT_PACKAGES` | Reserved for Phase 2. They have no effect yet, and only ever turn on when commerce is on. See the [E-commerce roadmap](ecommerce-roadmap.md). |
| `FEATURE_STORE_LOCATOR`, `FEATURE_WHOLESALE` | Reserved for Phase 3. They have no effect yet. |
| `FEATURE_ADMIN` | Turns on the admin area at `/admin` (sign-in and a read-only product list). Needs `DATABASE_PATH`, `ADMIN_ALLOWED_NETWORKS` and an account. Off: every `/admin` address is a 404. See [Admin area](admin.md). |
| `GEO_LOOKUP` | `census` (default): checkout checks delivery addresses' distance, and the admin area fetches ZIP code outlines, with the U.S. Census Bureau's free services (no key). `off`: no lookups; every delivery order is marked "distance not checked". `fake`: fixed answers for automated tests only; refused on a deployment or with a live key. See [Admin area](admin.md#delivery-and-pickup). |
| `UPLOADS_PATH` | Folder for photos uploaded in the admin area, e.g. `/srv/bosbrand/uploads` (outside every release; backed up with the database). Blank turns uploads off, and `/media/*` is then a 404. See [Admin area](admin.md#photos). |
| `ADMIN_ALLOWED_NETWORKS` | Networks that may reach `/admin`, comma-separated CIDRs, e.g. `192.168.20.0/24` or `127.0.0.1/32,::1/128`. Required with `FEATURE_ADMIN`; the site won't start if one is mistyped. A second layer only: see [How it is protected](admin.md#how-it-is-protected). |
| `PREVIEW_DRAFTS` | Shows draft products and recipes (e.g. chocolate, cinnamon). **Private preview deployments only, never production.** |

**Leave commerce off in production** until order notifications (Phase 2, stage 3) are built and the items in [Outstanding information](outstanding-information.md) section 10 are done.

## Stripe

Needed only when commerce is on. Get the keys from the Stripe Dashboard → Developers → API keys. Use **test-mode keys** (`sk_test_…`) locally and on preview deployments; the site refuses to start with a live key there, and refuses a test key in production.

| Variable | Purpose |
| --- | --- |
| `STRIPE_SECRET_KEY` | **Secret.** Required when commerce is on. `sk_…` (or a restricted `rk_…` key with write access to Checkout Sessions and read access to Prices and Shipping Rates). Never in a `NEXT_PUBLIC_` variable. |
| `STRIPE_PUBLISHABLE_KEY` | `pk_…`. Not used yet (hosted Checkout doesn't need it); accepted so it can sit beside the secret key. |
| `STRIPE_WEBHOOK_SECRET` | **Secret.** `whsec_…`. Required when commerce is on: the signing secret of the order webhook (below). |
| `STRIPE_AUTOMATIC_TAX` | `true` asks Stripe Tax to add sales tax at checkout. Set up Stripe Tax (and confirm Texas sales-tax rules) first. Default `false`. |

When commerce is on, `CONTACT_EMAIL_PROVIDER` must also be `resend` (or `log` locally): order emails use it. They go to `CONTACT_TO_EMAIL`, and customer confirmations come from `CONTACT_FROM_EMAIL`, so that address's domain must be verified in Resend.

### Order webhook
Stripe tells the site about each payment through `/api/stripe/webhook`. The site then emails Bo’s the order (delivery address and day, or pickup place and time; customer contact; items; this year's sales against the configured annual limit) and emails the customer a confirmation with the producer identification. Each order is announced once, even if Stripe resends the event.

- **Stripe Dashboard** (test mode, then again in live mode): Developers → Webhooks → Add endpoint.
  - URL: `https://<your domain>/api/stripe/webhook`.
  - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.
  - Copy the endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`. Test and live endpoints have different secrets.
- **Locally**, with the [Stripe CLI](https://docs.stripe.com/stripe-cli): `stripe listen --forward-to localhost:3000/api/stripe/webhook`. It prints a `whsec_…` secret to use while it runs.
- If an email can't be sent, the site asks Stripe to retry (for up to three days). Failed deliveries show under the endpoint in the Dashboard.
- Also turn on Stripe's own emails (Settings → Emails: successful payments) for customer receipts.

Set up in Stripe, in test mode first and again in live mode: **products and prices**, where each Price's lookup key is the site's SKU (e.g. `BOS-ORIGINAL-4OZ`), with the same amount as the site's confirmed price. Delivery fees come from the site's own settings, so no shipping rates are needed in Stripe.

## Cottage food compliance

Required when commerce is on in cottage food mode.

| Variable | Purpose |
| --- | --- |
| `DSHS_REGISTRATION_NUMBER` | Your DSHS cottage food registration number. Shown to the customer **after** payment, as the label identification. |
| `OPERATOR_LABEL_ADDRESS` | Only if you aren't registered: the address the label must carry. Shown only after payment. Prefer registering, so your home address isn't used. |
| `OTHER_SALES_YTD` | Gross sales this calendar year from everything **except** the website (markets, permitted vendor wholesale, other direct sales), as `YEAR:DOLLARS`, e.g. `2027:1834.50`. **With a database (`DATABASE_PATH`) use the sales log in `/admin/sales` instead** ([Admin area](admin.md#sales-log)) and leave this unset: if set it is added to the log. Without a database it is required: update it regularly. Website sales come from Stripe automatically. Checkout stops entirely if it is missing (without a database) or from last year, so **update or remove it on January 1**. **Before launch:** the code's annual limit is presently the $150,000 statutory baseline; confirm and implement the applicable inflation-adjusted limit for that year. The website total is cached for 60 seconds, so pause commerce well below the ceiling rather than relying on it as an atomic reservation system. |

At $75,000, $100,000, $125,000 and $140,000 of combined sales the server log records a warning (order emails will carry it too, from stage 3).

## Set by the host

| Variable | Purpose |
| --- | --- |
| `VERCEL_ENV` | Set by Vercel. Anything other than `production` blocks indexing and requires a Stripe test key. |
| `VERCEL_PROJECT_PRODUCTION_URL` | Set by Vercel. Used for `SITE_URL` when that isn't set. |
| `VERCEL` | Set by Vercel. Marks the site as https for the security policy. |
