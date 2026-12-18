# Implementation roadmap

This is the working order for taking Bo’s from the current tested codebase to a self-hosted site with editable products and, later, online ordering. Finish and verify each stage before starting the next.

## Priority 0: decisions that block implementation

- [x] Choose how the administrator reaches `/admin`: private network/VPN only (recommended) or public internet. (Home network only.)
- [x] Record the Linux host: Debian 13 on `blake-web`, system Node 20.19.2 (Bo’s uses its own pinned Node 24 under `/opt/bosbrand`), LAN address `192.168.20.68`, dedicated service accounts and applications under `/srv`. The Bo’s domain is still undecided.
- [x] Use the host's existing direct systemd deployment model rather than introducing containers.
- [x] Define the backup destination. It must be outside the application directory and ideally outside the server. (An external drive; `/var/backups/bosbrand` on the server until it's attached.)

## Priority 1: self-hosting foundation

- [x] Replace Vercel-first documentation with the single-server Linux deployment model.
- [x] Add a LAN-only systemd service on `192.168.20.68:3010`, using a dedicated `bosbrand` account and `/srv/bosbrand` paths.
- [ ] Add an isolated nginx virtual host after a domain is purchased. Preserve the existing `blakemilam.com` and `blakdusttriviahost.com` sites.
- [x] Add a repeatable atomic deployment script: install locked dependencies, run checks, build, restart, verify health and restore the prior release on failure.
- [x] Add a health endpoint suitable for local monitoring.
- [x] Document secret-file permissions, LAN exposure, logs, graceful shutdown and code rollback. TLS remains deferred until a domain exists.
- [ ] Select an off-host backup destination, schedule the supplied backup command and complete a restore rehearsal before storing editable content. (Nightly backups and a restore script are built and installed. A real backup was checked and a practice restore completed on 2026-12-14. Still open: the destination is interim, on the server's own disk, until an external drive is attached.)
- [ ] Perform a production-like deployment rehearsal with commerce disabled.

Acceptance: the brand site survives a reboot, serves HTTPS through the reverse proxy, can be rolled back, and can be restored from backup.

## Priority 2: product persistence foundation

- [x] Add SQLite and versioned database migrations. Keep the database in a persistent data directory outside the Git checkout. (better-sqlite3; see [Database](database.md).)
- [x] Model products, variants, verifiable fields, images and revision history without weakening the existing Zod validation. (Each product is stored as its validated document, with SKU and QR uniqueness tables and append-only revisions. Uploaded images come in Priority 4.)
- [x] Import the current TypeScript product records with stable slugs and SKUs.
- [x] Introduce an asynchronous product repository so pages, checkout, sitemap, QR redirects and social images read from one source.
- [x] Remove the current module-load product maps from `proxy.ts`; database-backed content cannot be captured at build/startup and remain editable.
- [x] Keep a temporary read-only fallback and an export command so migration is reversible. (`PRODUCT_SOURCE=files` and `npm run db:export-products`.)
- [x] Add repository, migration and import tests. (Plus `npm run test:e2e:database`.)

Acceptance: public output and commerce safeguards are unchanged when the imported database contains the current products.

## Priority 3: secure product administration

- [x] Add authenticated `/admin` routes with secure session cookies, login throttling and CSRF protection. (Stage 1: sign-in, accounts from the command line, read-only product list; see [Admin area](admin.md).)
- [ ] Restrict admin access at the reverse proxy or VPN when private-only access is selected. (Today: LAN-only port plus an app-level network check; nginx rules are listed in [Admin area](admin.md#before-the-site-is-public).)
- [x] Build product list, create, edit, archive, preview and publish workflows. (Stage 2a: list, edit, draft, preview, publish, restore. Stage 2c: create, from blank or a copy, and delete if never published. Hiding or *discontinued* covers archiving. Stage 2d: QR codes, set once and permanent, with print downloads once the public domain is set.)
- [x] Support variants, prices, availability, descriptions, ingredients, allergens, storage, recipe versions and review sign-offs. (Stages 2a and 2b.)
- [x] Preserve explicit `pending` and `verified` states; editing a safety-critical value must clear the relevant approval when appropriate. (Stage 2b; see [Sign-offs](admin.md#sign-offs).)
- [x] Record who changed what and when in an append-only revision history.
- [x] Revalidate affected pages, sitemap and social metadata after publication.
- [x] Edit recipes (Stage 4: ingredients with quantities, steps, prep time, servings, photo, create, hide, delete if never shown; blank stays pending; saves go straight to the site; migration 6 copies the existing recipes in).
- [x] Edit farmers markets and market dates (Stage 3: markets, weekly repeats, cancel, hide; saves go straight to Find Us; append-only history; migration 5).
- [x] Track orders taken by hand (Stage 8a: the order board, built for a phone: one tap per step from made to delivered or picked up, undo, paid and how, what to make by day, edit, cancel and reopen; paid or handed-over orders count toward the sales total; contact details removed 90 days after closing; migration 10). Built to take website orders and registered cottage food vendors later.
- [x] Batches and stock (Stage 8b: counts, batches, sales without an order (optionally into the sales log), jars given away or damaged; orders set jars aside when made and take them when handed over; how many more to make; warnings only; migration 11).

Acceptance: an administrator can edit a draft and preview it, but incomplete or unapproved data can never make a product purchasable.

## Priority 4: product image management

- [x] Store uploads in a persistent media directory outside the Git checkout. (`UPLOADS_PATH`, `/srv/bosbrand/uploads` on blake-web. By decision, only the cleaned, resized copy is kept, not the untouched original.)
- [x] Validate file type from file contents, enforce size and pixel limits, generate safe filenames and reject executable formats. (JPEG, PNG and WebP only; 9 MB, because the proxy buffers at most 10 MB; 40 megapixels.)
- [x] Generate display derivatives and record width, height and alt text. (One upright sRGB copy up to 3000 px with metadata removed; `next/image` makes the sizes.)
- [x] Add image ordering, replacement and removal with protection against deleting files still in use. (Files are never deleted by the editor; `npm run db:media-unused` only touches files no version uses.)
- [ ] Include media in backup and restore tests. (Backups already archive uploads; the practice restore with a real photo is the acceptance test after deploy.)

Acceptance: uploaded jar photos render through the public product pages after restart and survive a full restore.

## Priority 5: business and launch content

- [ ] Enter and approve the final product descriptions, price, ingredients, allergens, storage and non-TCS determination.
- [ ] Add final jar photography and alt text.
- [ ] Complete story content, contact details, domain email and legal review.
- [ ] Confirm local delivery and pickup settings (entered in the admin area since Stage 6a: delivery weekdays and skipped dates, an order deadline the day before, ZIP codes, fee and minimum; pickup places with a public address, brief and map pin, and dated pickups; a missed-pickup note; migration 8). Since Stage 6b, delivery also needs a range (a base and miles, set on a map): checkout checks the ZIP code and the address's distance (Census geocoder; an address it can't find goes through marked "distance not checked"), and the Delivery & pickup page maps the covered ZIP areas (migration 9).
- [ ] Complete real-device, screen-reader and live-domain QA.

## Priority 6: commerce compliance closure

- [ ] Replace the hard-coded $150,000 baseline with the confirmed, year-specific inflation-adjusted cottage-food sales limit.
- [ ] Establish a conservative pause threshold or serialized reservation mechanism near the annual limit.
- [x] Record sales away from the website in the admin area (Stage 5: sales log, migration 7; checkout counts it whenever there is a database, plus `OTHER_SALES_YTD` if set; CSV download; append-only history).
- [ ] Confirm sales-tax treatment, DSHS identification and refund wording.
- [ ] Complete a real Stripe test-mode rehearsal and verify real order emails.
- [ ] Repeat the rehearsal on the production-like server before enabling live keys.

## Priority 7: optional growth features

Build these only in response to operational or customer demand:

1. Bundles.
2. Gift packages.
3. Store locator.
4. Subscriptions.
5. Registered cottage-food-vendor wholesale.
6. Customer accounts or broader business administration.

