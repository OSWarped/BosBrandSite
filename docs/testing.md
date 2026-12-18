# Testing

There are two layers:
- **Unit tests** (Vitest), which check content, settings and logic in milliseconds.
- **Browser tests** (Playwright), which build the real production site and use it the way visitors do, including automated accessibility checks.

```bash
npm run check               # lint + typecheck + unit tests (about 15 s)
npm run test:e2e            # browser tests: Chrome desktop + Android (about 1 min)
npm run test:e2e:browsers   # + Safari, iPhone, iPad, Firefox (about 3 min)
npm run test:e2e:commerce   # the whole purchase against a fake Stripe (about 2 min, builds separately)
```

**First time only:** run `npx playwright install` to download the test browsers.

Run `npm run check` before every commit, and the browser tests before merging to `main`.

## Unit tests: `src/**/*.test.ts(x)`

| File | Guards |
| --- | --- |
| `brand-guardrails.test.ts` | No ™ or ®, and never “Bo’s Nut Butters”, anywhere in the source |
| `content/content.test.ts` | All content is valid; drafts and pending facts stay hidden; unreleased products aren't for sale |
| `config/config.test.ts` | Environment validation, feature-flag safety rules, security headers |
| `lib/format.test.ts` | Dates, times, prices and lists in US formats and Texas time |
| `lib/structured-data.test.ts` | Search-engine data contains only verified facts, and the output is safe |
| `lib/forms/forms.test.ts` | Form validation, spam rules, rate limits, email and newsletter adapters (simulated) |
| `components/**` | Buttons, links, placeholders, and both form states |
| `app/seo-routes.test.ts` | The sitemap contains public pages only; the indexing switch works |

## Browser tests: `e2e/*.spec.ts`

These run against a production build on port 3100. Forms use the `log` providers, so nothing is sent.

| File | Covers |
| --- | --- |
| `smoke.spec.ts` | The homepage: kept short (hero, recipes band, story), calls to action, no placeholders or unconfirmed facts, the real Bo photo, accessibility |
| `navigation.spec.ts` | Header, footer, skip link, desktop nav, the mobile menu (focus trap, Escape, focus return) |
| `pages.spec.ts` | Every page loads with one heading and passes axe (WCAG 2.2 AA); real 404s for unknown and unreleased pages; recipe search |
| `forms.spec.ts` | Errors, success, honeypot, too-fast resend, and sending with JavaScript off |
| `seo.spec.ts` | Descriptions, canonical URLs, working social images, structured data, robots.txt, sitemap |
| `quality.spec.ts` | Every internal link works, titles are unique, security headers, no leaked placeholders, reduced motion, 320 px reflow |

## Products from the database: `npm run test:e2e:database`

[`scripts/e2e-database.mjs`](../scripts/e2e-database.mjs) creates a SQLite database in a temporary folder, imports `src/content/products.ts`, then runs the browser tests (desktop and mobile) and the purchase rehearsal with `PRODUCT_SOURCE=database`. Everything should pass exactly as with the files. It also switches the admin area on for localhost and creates a test account with a random password, so [`e2e/admin.spec.ts`](../e2e/admin.spec.ts) can sign in, list products and sign out (with `npm run test:e2e` that spec only checks `/admin` is a 404). Last, on its own because it changes The Original, [`e2e/admin-editing.spec.ts`](../e2e/admin-editing.spec.ts) edits, previews, publishes and restores a product, uploads, reorders and removes photos (with `UPLOADS_PATH` in the same temporary folder), creates a product from a copy, publishes it (checking Our Products, the sitemap and the homepage), hides it again and deletes a second, never-published one, gives a product a QR code and checks `/p/<code>` (and that printing is refused while the address is local), checks the public page updates, and runs accessibility checks on the admin pages. These admin files run one at a time (`--workers=1`), because a save in one would refresh pages another is checking. With it, [`e2e/admin-markets.spec.ts`](../e2e/admin-markets.spec.ts) adds a market and, straight after, weekly dates, checks Find Us and its event data, saves twice back to back (Find Us must keep the second save), cancels and deletes a date, hides the market and deletes a market that never had dates. And [`e2e/admin-recipes.spec.ts`](../e2e/admin-recipes.spec.ts) fills in a recipe (checking that blank fields stay "coming soon" and that Google recipe data only appears once it is complete), reorders an ingredient, adds a photo, creates, shows, hides and deletes recipes. And [`e2e/admin-sales.spec.ts`](../e2e/admin-sales.spec.ts) adds sales to the log, checks the year's total and the CSV download (refused when signed out), edits one and removes one. And [`e2e/admin-delivery.spec.ts`](../e2e/admin-delivery.spec.ts) fills in the delivery settings (the range by clicking the map, suggested ZIP codes, outlines drawn after saving), adds a pickup place with a map pin and a pickup, checks what customers could choose, and cancels the pickup. And [`e2e/admin-orders.spec.ts`](../e2e/admin-orders.spec.ts), at phone size, takes a pickup order and a delivery order (checking the mistakes are explained), taps them through every step, undoes a tap, marks one paid, checks the Sales page and the CSV (order numbers only, no names), edits one, cancels it (it stops counting) and reopens it, with accessibility checks on each page and the board checked at desktop size too. And [`e2e/admin-stock.spec.ts`](../e2e/admin-stock.spec.ts), at phone size, counts the jars, records a batch, a sale without an order (added to the sales log) and a jar given away, follows an order from set aside to picked up, and removes the sale (its sales log entry goes too). The database is deleted afterwards. See [Database](database.md).

## Purchase rehearsal: `e2e-commerce/`

`npm run test:e2e:commerce` builds the site with online ordering switched on into `.next-commerce-e2e/`, so it doesn't replace the normal build. It runs it on port 3101 next to [`fake-stripe.mjs`](../e2e-commerce/fake-stripe.mjs), a small local stand-in for the Stripe API on port 12111. Nothing touches a real Stripe account.

- **Test content:** the product and delivery details come from [`src/content/fixtures/e2e.ts`](../src/content/fixtures/e2e.ts). Every value is fake and labelled "E2E".
- **Three switches make this possible:** `CONTENT_FIXTURES=e2e`, `STRIPE_API_BASE` and `GEO_LOOKUP=fake` (fixed address lookups and ZIP outlines instead of the Census services: house number 999 is far away, 404 isn't found, 503 fails). The site refuses to start with any of them on a deployment or with a live key. `npm run test:e2e:database` sets `GEO_LOOKUP=fake` too.

| Test | Covers |
| --- | --- |
| Label before purchase | Label information, allergens, cross-contact advisory, storage, disclosure, notice, accessibility |
| Local delivery | Bag → delivery details → Stripe (disclosure beside Pay) → confirmation (producer ID, no address shown, bag emptied) → signed webhook → order marked announced; a resent event is accepted |
| Pickup | No address sent to Stripe; place and time recorded |
| Discount code | The bag mentions codes; a products-only code on Stripe's page; the confirmation lists items at full price with one Discount row; the delivery fee isn't discounted |
| Free order | A code that makes the order $0: confirmed, no PaymentIntent, webhook still accepted |
| Outside the area | ZIP refused on the server before Stripe is called; input kept |
| Beyond the range | A covered ZIP but an address further than the range: refused before Stripe |
| Address not found | Goes through on the ZIP code, recorded as "distance not checked" |
| Cancel | Returns to the bag unchanged |
| Webhook security | Unsigned requests refused; unknown orders show nothing |

This suite uses a fake Stripe. Before launch, also rehearse once against **real Stripe test mode**: see [Launching online ordering](launch-online-ordering.md).

When a test fails, Playwright saves a screenshot and an error report in `test-results/`. Run `npx playwright test --reporter=html` and then `npx playwright show-report` for a browsable report.

## Accessibility

[axe-core](https://github.com/dequelabs/axe-core) runs on every page with the WCAG 2.0, 2.1 and 2.2 A and AA rules. Any violation fails the test.

Automated checks catch roughly a third to a half of real accessibility problems. The rest need people, so see the manual checklist in [qa-report.md](qa-report.md):
- screen readers (VoiceOver, NVDA);
- real devices;
- zoom.

## Writing a test

- **Content and logic:** add a `*.test.ts` next to the code. Server-only modules work in tests.
- **Pages and behavior:** add to the matching `e2e/*.spec.ts`.
  - Find elements by role and visible label (`getByRole`, `getByLabel`), as an assistive technology would.
  - Scope to `page.getByRole("main")` when the footer has a matching field.
  - Forms reject submissions faster than 3 seconds, so use the `waitLikeAHuman` helper.

## Continuous integration (optional)

To run the tests on every push to GitHub, add `.github/workflows/ci.yml`:

```yaml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - run: npm run check
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e
```
