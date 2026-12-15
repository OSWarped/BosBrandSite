# Bo’s: official website

The website for **Bo’s**, a specialty food company in Fulshear, Texas, and its flagship product, **The Original: Mixed Nut Butter**. *Short on Ingredients. Long on Flavor.*

Built with Next.js 16, React 19, TypeScript and Tailwind CSS 4. Pages are prerendered for speed, accessible to WCAG 2.2 AA, and ready for search and social sharing. Online selling is built in but switched off until the business turns it on.

## Quick start

Requires Node.js 22.12 or newer for the full toolchain (developed on Node 24, and the server runs Node 24).

```bash
npm install
cp .env.example .env.local   # optional: every setting has a safe default
npm run dev                  # http://localhost:3000
```

With no settings at all, the site runs in its launch configuration:
- forms are shown but not yet accepting messages;
- analytics is off;
- e-commerce is off.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Editing content](docs/content-guide.md) | Changing products, prices, recipes, market dates, FAQ, story, photos and legal pages |
| [Outstanding information](docs/outstanding-information.md) | Everything the business still needs to supply or decide before launch |
| [Deployment](docs/deployment.md) | Running the site on its local Linux server, HTTPS, backups and post-launch checks |
| [Implementation roadmap](docs/implementation-roadmap.md) | Priority order for Linux self-hosting, editable products, image uploads and commerce launch |
| [Environment variables](docs/environment.md) | Every setting in `.env.example`: what it does and when it's required |
| [Testing](docs/testing.md) | Unit, browser and accessibility tests, and how to run them |
| [E-commerce roadmap](docs/ecommerce-roadmap.md) | Phases 2 and 3: online sales with Stripe Checkout, local delivery and pickup, subscriptions, wholesale |
| [Admin area](docs/admin.md) | Signing in at `/admin`, editing and publishing products, photos, accounts, how it is protected |
| [Database](docs/database.md) | Products in SQLite: how it works, the `db:*` commands, switching the server to the database and back |
| [Launching online ordering](docs/launch-online-ordering.md) | Step-by-step: rehearse in Stripe test mode, preview, go live, run day to day, pause or roll back |
| [Regulatory compliance](docs/regulatory-compliance.md) | How the site meets the Texas Cottage Food Law requirements in [website-regulations.md](docs/website-regulations.md), and what's still open |
| [QA report](docs/qa-report.md) | Stage 8 results, fixes, performance and remaining manual checks |
| [Brand assets](brand-assets/README.md) | Where original photos live and how to add new ones |

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run check` | Lint, typecheck and unit tests: run before every commit |
| `npm run test:e2e` | Browser tests in Chrome (desktop and Android) against a production build |
| `npm run test:e2e:browsers` | The same plus Safari, iPhone, iPad and Firefox |
| `npm run test:e2e:commerce` | The whole purchase (bag, delivery or pickup, checkout, order emails) against a fake Stripe |
| `npm run test:e2e:database` | The browser tests and the purchase rehearsal with products read from a temporary SQLite database |
| `npm run db:migrate` / `db:status` / `db:import-products` / `db:export-products` | Database commands (need `DATABASE_PATH`): see [Database](docs/database.md) |
| `npm run db:admin -- <list\|add\|password\|disable\|enable>` | Admin accounts: see [Admin area](docs/admin.md) |
| `npm run db:media-unused [-- --delete]` | Uploaded photos no version uses: see [Photos](docs/admin.md#photos) |

## How the project is organized

```
src/
  app/            Pages and routes (one folder per URL), sitemap, robots, social images
  components/     UI: brand (logos), layout, sections, forms, products, recipes, ui primitives
  content/        ← All business content: products, recipes, markets, FAQ, story, legal
  config/         Environment validation, feature flags, navigation, security headers
  lib/            Content access, formatting, forms, SEO and structured data
  assets/fonts/   Fonts for generated social images
public/
  branding/       The nine official logo SVGs (served as supplied)
  images/         Web-ready photos
brand-assets/     Full-resolution originals (not served)
e2e/              Playwright browser tests
docs/             Guides listed above
```

## Ground rules

These come from the brand brief and are enforced by code and tests:

- **The company is “Bo’s”.** Never “Bo’s Nut Butters”, and no ™ or ® symbols anywhere.
- **Logos are only the supplied SVG files** in `public/branding/`. Never recreate the wordmark in a font.
- **No invented facts.** Prices, nutrition, allergens, ingredients, shelf life, health claims, reviews, contact details, social handles, market dates and certifications are published only once the business confirms them. Until then each is stored as `pending(...)` in `src/content/`, and the site shows a neutral “coming soon” instead. See [Editing content](docs/content-guide.md).
- **Unreleased products** (chocolate, cinnamon) are drafts and never appear publicly.
- **E-commerce stays off** until the business has confirmed the regulations that apply to selling food online. See the [E-commerce roadmap](docs/ecommerce-roadmap.md).
- **Secrets stay on the server.** Only `NEXT_PUBLIC_*` variables reach the browser, and those must never hold secrets.

## Brand palette

| Name | Hex | Used for |
| --- | --- | --- |
| Navy | `#071628` | Page background (the whole site is dark) |
| Cream | `#FFF0CC` | Text |
| Red | `#D81019` | Calls to action (buttons); never text, which is too dark to read on navy |
| Gold | `#C99A48` | Accents, small labels, hover states and rules |
| Almond | `#BD8654` | Secondary accents |

Supporting tints: navy-soft `#13253B` for bands and panels, navy-raised `#1C3049` for hover and selected states, and red-soft `#F28B82` for error messages only. Printing switches to black on white.

Type: Libre Caslon Display and Libre Caslon Text for headings, Source Sans 3 for body text. Tokens are defined in `src/app/globals.css`.
