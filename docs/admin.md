# Admin area

`/admin` is where Bo’s manages products: sign in, edit a product as a draft (including its label and safety information), preview it, give the label and safety sign-offs, and publish it. It also creates new products, manages photos and QR codes, keeps the farmers markets and market dates on Find Us up to date, edits recipes, keeps the sales log, tracks orders on the order board and keeps count of the jars in stock.

It is off unless `FEATURE_ADMIN=true`. When it is off, or you aren't on an allowed network, every `/admin` address is a plain 404 page, the same as any address that doesn't exist.

## How it is protected

Three layers, in order of importance:

1. **The home network.** The site listens on `192.168.20.68:3010`, which the router doesn't forward and the server's firewall (ufw) opens to `192.168.20.0/24` only. Nobody outside the house can reach it at all. This is the real gate.
2. **Allowed networks** (`ADMIN_ALLOWED_NETWORKS`, e.g. `192.168.20.0/24`). The site itself refuses `/admin` to any other address. This is a backup only: the address comes from the `X-Forwarded-For` header, and someone who can connect to the site directly can write that header themselves. It becomes trustworthy only behind nginx configured as described in [Before the site is public](#before-the-site-is-public).
3. **An account and password.**
   - Passwords are at least 12 characters, stored only as scrypt hashes.
   - After 5 wrong attempts within 15 minutes for one username, or from one address, sign-in is refused until the 15 minutes pass. The same throttle means someone on the home network could keep an account locked out by repeatedly guessing; if that ever happens, it shows in the attempts table.
   - A wrong username and a wrong password give the same message.
   - Signing in sets a session cookie that is HttpOnly (page scripts can't read it), SameSite=Strict (other sites can't send it) and limited to `/admin`. The cookie holds a random token; the database keeps only its hash. Sessions last 12 hours.
   - Next.js accepts form submissions (Server Actions) only from this site's own pages, which together with SameSite=Strict prevents cross-site request forgery.

Admin pages are marked `noindex`, sent with `Cache-Control: no-store`, and left out of the sitemap and `robots.txt` (listing them there would advertise them).

### The plain-HTTP caveat

On the LAN the site is plain HTTP, so the password and session cookie cross the home Wi-Fi unencrypted. Anyone able to watch traffic on that network could capture them. That is acceptable only on a network you trust. Once the site moves behind nginx with HTTPS, the cookie is automatically marked `Secure` (it follows `SITE_URL`).

## Accounts

Accounts are managed from the command line on the server; there is no sign-up page. Passwords are typed at a hidden prompt (twice), or piped in with `--password-stdin`. Never put a password on the command line itself: it would be saved in shell history.

| Command | Does |
| --- | --- |
| `npm run db:admin -- list` | Lists accounts. |
| `npm run db:admin -- add <username>` | Adds an account. Usernames are 2 to 32 letters, digits, dots, dashes or underscores, and aren't case-sensitive. |
| `npm run db:admin -- password <username>` | Sets a new password and signs that person out everywhere. |
| `npm run db:admin -- disable <username>` | Blocks sign-in and signs them out. |
| `npm run db:admin -- enable <username>` | Allows sign-in again. |

On blake-web, run them as the service account. The account's folders aren't readable by your own account, so the command changes folder as `bosbrand`:

```bash
sudo -u bosbrand bash -c 'cd /srv/bosbrand/app && export PATH=/opt/bosbrand/node/bin:$PATH DATABASE_PATH=/srv/bosbrand/data/bosbrand.sqlite && npm run db:admin -- add <username>'
```

## Turning it on (blake-web)

Each `sudo` step runs in your own terminal.

1. **Deploy this version** (`sudo deploy/systemd/deploy-release.sh --apply`). The deploy migrates the database, which adds the account tables.
2. **Add your account** with the command above, replacing `<username>`.
3. **Switch it on:** add these lines to `/etc/bosbrand/environment` (`sudoedit`), then restart the service:
   ```
   FEATURE_ADMIN=true
   ADMIN_ALLOWED_NETWORKS=192.168.20.0/24
   ```
   ```bash
   sudo systemctl restart bos-brand-site.service
   ```
   The site refuses to start if the networks are mistyped, so check `systemctl status bos-brand-site.service` afterwards.
4. **Sign in** at `http://192.168.20.68:3010/admin` from a computer at home (or connected to the home network by VPN). If the browser times out instead of showing a page, the firewall rule for port 3010 is missing: see [Install the LAN service](deployment.md#install-the-lan-service).

**Switching off:** set `FEATURE_ADMIN=false` and restart. Accounts stay in the database.

## Editing products

Choose a product from the list at `/admin`.

1. **Edit and save a draft.** The form shows the live product, or your draft if there is one. Saving checks every field and says exactly what's wrong. Nothing on the public site changes.
2. **Preview.** Shows the product page exactly as visitors would see it with the draft published.
3. **Publish**, with an optional note for the history. The public pages update within a few seconds. **Discard draft** throws the draft away instead.

What you can edit: name, category, short description, description (blank line between paragraphs), suggested uses, whether it's shown on the site, availability, featured ingredients, related recipes, search title and description, for each size its label, net weight and price, and the label and safety information below. You can add a size but not remove one (past orders refer to it). The web address (slug) never changes, and a QR code never changes once published ([QR codes](#qr-codes)): printed jars point to them.

**Prices:** a price is either *confirmed* (shown on the site) or *not confirmed yet*, with a note saying what's needed. While not confirmed, any amount you enter is kept as a working figure and never shown.

**Publishing refuses** anything that breaks the content rules, and lists the reasons. A to-do list on the edit page shows them before you try:
- a product that is *coming soon* can't be shown on the site;
- *available online* needs complete, approved label information and a confirmed price (and online sales stay off anyway until commerce is switched on);
- SKUs must be unique, and featured ingredients and related recipes must exist;
- if the live product changed after your draft started (say, a restore or an import), publishing is refused rather than quietly undoing that change.

### Label and safety information

Copy these exactly from the approved label:

| Field | How to enter it |
| --- | --- |
| Ingredients | One per line, in label order. |
| Allergens | The "Contains" list, one per line; the allergen statement and a cross-contact advisory if the label has them. |
| Nutrition Facts | Serving size, servings per container, and one row per line: `Label \| amount \| % daily value` (the daily value is optional), e.g. `Total Fat \| 17g \| 22%`. |
| Storage instructions | As printed. |
| TCS classification | Not TCS (shelf stable) or TCS. Only non-TCS foods can be sold online for now. |
| Recipe version | As on the current label, e.g. `2027-01`. |

Each fact is **confirmed** (shown on the site) or **not confirmed yet**, with a note saying what's needed. Anything entered for an unconfirmed fact is kept as a working copy and never shown.

**Allergen reminder:** if an ingredient suggests a common allergen (milk, egg, fish, shellfish, peanuts, wheat, soy, sesame, or a tree nut by name) that the "Contains" list doesn't mention, the edit page shows a reminder. It's only a prompt to check the label, never a rule: the approved label decides what's correct.

### Sign-offs

A product needs two sign-offs before it can be sold online. Each is its own step in the **Sign-offs** panel, never part of the edit form, and giving one means ticking a confirmation:

- **Label approval:** every label fact on the preview matches the printed label. Needs ingredients, allergens and storage confirmed.
- **Safety review:** storage and food-safety requirements are established and the TCS classification is right. Needs storage and TCS confirmed.

**Saving a change clears a sign-off that depends on it:**

| Changing any of these | Clears |
| --- | --- |
| ingredients, allergens, nutrition, storage, recipe version, product name or category, a size's label or net weight | label approval |
| ingredients, allergens, storage, TCS classification, recipe version | safety review |

Confirming or un-confirming one of those facts counts as a change. Changing a fact's working copy while it's still unconfirmed doesn't. Sign-offs are given on the draft and go live when it's published. The history records each one given, withdrawn or cleared, with who and when. Publishing also refuses a sign-off that stands on unconfirmed facts.

**History:** every publish is recorded with who, when and the note. *Restore as draft* turns any earlier version into the draft, ready to preview and publish. Nothing is ever deleted from the history.

**The database is now the master copy** of any product you publish: see [Database](database.md). Back up after important edits until the external backup drive is attached.

## Creating products

**New product** on `/admin` opens a short form: name, web address, category, SKU, size and net weight. Leave the web address blank to make it from the name (*Honey Cinnamon* becomes `/products/honey-cinnamon`), and the SKU blank to make one from that (`BOS-HONEY-CINNAMON-4OZ`). Both are fixed once the product exists, so check them first. The address `new` is reserved, and an address that any product has ever used can't be used again.

**Start from** a blank product, or a copy of an existing one. A copy brings over the descriptions, suggested uses, ingredients, allergens, nutrition, storage, the TCS answer and the price, but every label and safety fact and the price arrive *not confirmed yet*, noting where they came from. Sign-offs, photos (it gets the placeholder image), featured ingredients, related recipes, search wording and the QR code aren’t copied.

A new product starts **hidden** and **coming soon**, so nothing changes on the public site. It then opens on the edit page: fill it in, save a draft, set it to *Shown* with an availability other than *coming soon*, and publish. Our Products, the sitemap and the homepage pick it up within a few seconds. (With two or more products available, the homepage shows them side by side under "Find Your Favorite.")

**Deleting.** A product that has never been on the site has a **Delete** box at the bottom of its edit page (tick to confirm). Its history is kept and its web address stays taken. Once a product has been published, even if it's hidden again, it can't be deleted: links, orders and the history refer to it. Hide it or mark it *discontinued* instead.

## QR codes

Each product can have one QR code: a short code such as `original`, making the permanent link `/p/original` that opens the product's page. The **QR code** box on the edit page:

- **Setting one.** A product without a code gets a field, suggesting its web address. **Save QR code** puts it in the draft, and it goes live when you publish. Until then you can change it.
- **Permanent once published.** After that the box only shows the code: it can't be changed or removed (restoring an older version without it is refused too). No other product can ever use it, including a code that belonged to a deleted product.
- **Preview.** The box shows the code and the full link it holds.
- **Hidden products:** the code stays, but the link shows "page not found" until the product is shown again.
- **Printing.** **Download SVG** (for the label printer; sharp at any size) and **Download PNG** (2400 px). Both are black on white with the standard blank border and enough error correction to survive a smudge. Downloads only appear once `SITE_URL` is the site's public `https://` address: while it's a home-network address, a printed code would only work at home. When the domain is set, the same codes download pointing at it; nothing needs redoing.

Print a test label and scan it with a phone before printing a batch. QR codes add to the printed label; they never replace anything the label must show.

## Markets and dates

**Markets and dates** on `/admin` lists the farmers markets, whether each is shown on Find Us, its next date and how many upcoming dates it has. Unlike products there are no drafts: **every save goes straight to Find Us**, within a few seconds.

- **New market:** name, street address, city, state, ZIP code, and optionally the regular schedule ("Saturdays, 8 am – noon"), a short description, the market's website and a directions link. Leave the directions link blank to use a Google Maps search for the address. Enter details exactly as the market publishes them.
- **Add dates** on the market's page: date, start and end time (Texas time), status and an optional note. **Repeat** adds the same day and time every week for up to 26 weeks. A day the market already has a date is refused (edit that date instead). Dates can't be added in the past.
- **Change, cancel or delete a date:** choose it in the list. To tell visitors a date is off, set it to **Cancelled**, with a note such as "Rained out": Find Us keeps showing it, marked cancelled, until the day passes, and tells search engines it's cancelled. **Tentative** dates are shown as tentative but not announced to search engines. **Delete** only a date added by mistake.
- **Past dates** drop off Find Us by themselves and stay listed under *Past dates* on the market's page.
- **Hide a market** (Shown on Find Us → Hidden, then Save market) to take it and all its dates off the site. A market that has ever had a date can't be deleted, only hidden; one that never had dates can be deleted from the bottom of its page.
- **History:** every change is recorded with who made it and when (dates added together show as one line). Nothing in the history can be changed or deleted.

Find Us shows "Market dates coming soon" whenever there are no upcoming dates at shown markets. Markets follow `PRODUCT_SOURCE`: with `files`, Find Us reads `src/content/markets.ts` and the admin list only shows the database.

## Recipes

**Recipes** on `/admin` lists every recipe, whether it's shown, and what it still needs to be complete. Like markets, there are no drafts: **every save goes straight to the site** (the recipe page, the recipes list, product pages that link to it and the sitemap update within a few seconds).

- **Edit a recipe:** title, description, categories (separated by commas), ingredients, steps (one per line), prep time in minutes, servings, the products it's made with, and whether it's shown.
- **Ingredients:** one row each, with its quantity and, if it's a Bo’s product, a link to it. **Add an ingredient**, **Move up**, **Move down** and **Remove** change the list; the order on the site is the order here.
- **Blank means "not confirmed yet".** A quantity, the steps, the prep time or the servings you fill in are treated as confirmed. Anything left blank stays not confirmed: the recipe page says the full recipe is coming soon, and search engines get no recipe details. Fill a field in only once the recipe has been tested. When everything is filled in, the box on the right says **Complete**, the "coming soon" note goes, and Google can show it as a recipe (its recipe cards also need a photo).
- **Photo:** one main photo with a description (alt text), uploaded and checked like product photos. It goes live at once. **Remove photo** puts the labelled placeholder back.
- **New recipe:** title, web address (made from the title if left blank; fixed once created), a category and a description. It starts **hidden** with nothing confirmed. Fill it in, then set it to Shown. To show it on a product's page, tick it under *Related recipes* on the product's edit page and publish.
- **Hiding and deleting:** set a recipe to Hidden to take it off the site. One that has never been shown, and that no product links to, can be deleted from the bottom of its page; its history is kept and its web address stays taken.
- **History:** every change is recorded with who made it and when.

Recipes follow `PRODUCT_SOURCE`: with `files`, the site reads `src/content/recipes.ts` and this list only shows the database. Migration 6 copied the recipes from that file into the database, which is their master copy from then on.

## Delivery and pickup

**Delivery and pickup** on `/admin` sets how online orders reach customers. Like markets, there are no drafts: **every save goes straight to the site** (the Delivery & pickup page and checkout, once selling online is on). Blank means not confirmed, and nothing that depends on it is offered. The top of the page shows what customers could choose right now.

- **Order deadline:** orders for a date close at this time (Texas) the day before. Nothing is offered until it is set.
- **Book ahead:** how many weeks ahead checkout offers dates.
- **Local delivery:** the weekdays you deliver (customers choose an actual date; no time window, you arrange the time), the ZIP codes (checkout refuses any other), the area in words, the fee (0 for free) and the minimum order. **Skip these dates** takes out a holiday or a week away without changing the weekdays.
- **Delivery range:** your base (click the map, or paste coordinates) and how many miles you deliver, in a straight line. Delivery isn't offered until it is set. The map shows the range as a gold circle and your saved ZIP codes shaded. **Suggest ZIP codes in range** lists the ZIP code areas that reach into the circle; **Use these ZIP codes** puts them in the field (edit before saving: some only touch the edge). The base is never shown to customers.
- **How checkout checks an address:** the ZIP code must be on your list, *and* the address must be within the range. Checkout looks the street, city and ZIP up with the U.S. Census Bureau's free address service (never the customer's name, phone or email). An address further away is refused, with the distance. If the lookup can't find the address (new streets, rural routes) or doesn't answer within 5 seconds, the order goes through on the ZIP code alone, and your order email says **Distance NOT CHECKED**: check it before you go. Other orders' emails say how far they are.
- **ZIP code outlines:** saving the settings fetches each new ZIP code's outline from the Census Bureau (TIGERweb) and stores it, for the maps; up to 25 per save. If one can't be fetched, the save still works and the message says so: save again later to retry. Checkout doesn't need the outlines.
- **Pickup places:** public places only, since the address is shown on the site; a new address needs the "public place" box ticked. Each has a name, where exactly to find you (“North end of the market, look for the navy tent”), the address and an optional map pin. Click the map to drop the pin, or paste coordinates from Google Maps; customers get an **Open in Maps** link to the pin (or to the address). A place can be at one of your markets, which fills in its name and address. Hide a place to stop offering it; one that never had pickups can be deleted.
- **Pickups:** a date and time at a place, or the same each week for several weeks. **Cancel** one to stop offering it (it shows as cancelled); delete it only if it was added by mistake. Customers who already ordered for a pickup aren't told automatically: contact them from their order emails.
- **Missed pickups:** your own wording on what happens if a customer can't make it (for example, collecting it at the next market). It's shown with pickups, on the confirmation page and in the order email; hidden while blank.
- The server switches `FEATURE_LOCAL_DELIVERY` and `FEATURE_LOCAL_PICKUP` (and selling online itself) still have to be on; the page says when one is off.

The map images come from OpenStreetMap. Customers see a map too, on the Delivery & pickup page (only while selling online is on): the shaded ZIP code areas you deliver to, never your base or the circle. With `PRODUCT_SOURCE=files` the site reads `src/content/fulfillment.ts` (no outlines, so no map); migration 8 copied it (nothing confirmed, no places) into the database. `GEO_LOOKUP=off` stops all Census lookups: every delivery order is then marked "distance not checked" and no outlines are fetched.

## Sales log

**Sales** on `/admin` records sales made away from the website (farmers markets, private orders), which count toward the Texas cottage food limit on gross sales for the calendar year.

- **One entry per market day or order, as a total:** the date (today or earlier), where (one of the markets, or *Somewhere else* with a few words), the total in dollars and an optional note. No customer details. Leave out sales tax. Refunds aren't subtracted, so the total errs on the high side.
- **The year's total** adds the log, website sales (from Stripe, only while selling online is on) and the `OTHER_SALES_YTD` setting if it is set, against the limit. The page says plainly that the limit isn't confirmed for the year yet: the code uses the $150,000 starting figure until this year's inflation-adjusted figure is confirmed.
- **Orders** from the order board are a line of their own (see [Orders](#orders)): don't log them here too.
- **Checkout uses it:** whenever the site has a database, checkout and order emails count the log and the order board's orders, plus `OTHER_SALES_YTD` if set. Once your other sales are in the log, remove `OTHER_SALES_YTD` (or they count twice); one left over from last year pauses checkout, as before. If the log can't be read, checkout pauses.
- **Edit or remove** an entry from its page. Every addition, edit and removal is kept, with who made it and when; *Recent changes* shows the latest.
- **Download** a year as a CSV file for your records or an accountant.

## Orders

**Orders** on `/admin` is the order board: orders taken by hand (in person, by phone or by message), from the day they're taken until they're handed over. It's built for a phone.

- **New order:** the customer's name, an optional phone and email, the jars (+ and − for each size of each product on sale or sold out), pickup (a pickup place, a market, or *Somewhere else*) or delivery (an address), the day, whether it's paid and how (cash, card, Venmo, other), and where it's at: *Still to make*, *Made, ready*, or *Already handed over* for recording an order after the event. The total comes from the confirmed prices; type it instead for a discount, or while a price isn't confirmed. Each line keeps the price it was taken at.
- **The board** has four tabs: *To make* (with *What to make*, the jars still to make added up by day), *Ready*, *Out for delivery* and *Done* (finished and cancelled, the 50 most recent). Each order shows one big button for its next step: *Made*, then *Picked up* for a pickup, or *Out for delivery* and then *Delivered* for a delivery. Unpaid orders also show *Mark paid*, then one tap for how. Delivery orders that are ready or out show the address and a phone link.
- **Undo:** each tap shows what happened at the bottom of the screen with an *Undo* button for 10 seconds. A tap from an out-of-date screen (someone else already moved the order) is refused and the board is brought up to date.
- **The order's page** (tap its number) shows everything, the history (who did what, when), the form to change it, and *Cancel order* (with a tick). A cancelled order can be reopened at the stage it was at.
- **Sales:** an order counts toward the year's sales once it's paid or handed over, whichever comes first, on that day; a cancelled one doesn't. The Sales page shows orders as their own line, checkout counts them toward the limit, and the CSV download lists them by order number only. Don't add them to the sales log too.
- **Contact details** (phone, email, delivery address) are stored apart from the order and its history, and removed for good 90 days after an order is finished or cancelled; the name, jars, amount and dates stay with the sales records. The removal runs whenever the order pages are opened, so no background job is needed. Backups keep copies until they are replaced.
- **Later:** the tables are built for website orders and for registered cottage food vendors (businesses) too, but neither exists yet: selling to businesses stays off until vendor registration and agreements are checked ([website regulations](website-regulations.md#11-future-wholesale-support)). Stock is below.

### An account for each person

Give each person who takes orders their own account, so the history says who did what. They type their own password at the hidden prompt (see [Accounts](#accounts)); never share one.

## Stock

**Stock** on `/admin` keeps count of the jars of each size. It never stops an order: low or short stock is only a warning.

- **Start with a count** of the jars you have (*Count the jars*: a number for each size, or leave a size empty to skip it). A count corrects the recorded number to match the shelf, so do one whenever the numbers drift.
- **Batch made** adds jars (with an optional recipe version and note). **Sold without an order** takes jars sold at a market or elsewhere; give the total to add it to the sales log at the same time, or leave it empty if you log the market day on the Sales page. **Given away or damaged** takes jars too and needs a few words on what happened.
- **Orders take their own jars:** made orders not handed over yet are *set aside*; once handed over, their jars are out. This follows the order through undo, cancel, reopen and edits, so never record an order's jars by hand.
- **The page** shows, for each size, the jars on hand, set aside and available, and how many more to make for orders still to make. The order board's *What to make* says the same once stock has been started.
- **A mistake?** Open the entry under *Recent* and remove it (with a tick), then record it again. A sale removed this way also leaves the sales log. Every entry and removal is kept, with who and when.
- The public site never shows stock.

## Photos

The **Photos** section of a product's edit page adds, describes, reorders, replaces and removes its photos. Like every other edit, photo changes go into the draft. Nothing changes on the public page until you publish.

- **Formats:** JPEG, PNG or WebP, up to 9 MB and 40 megapixels. iPhone HEIC photos are refused with a note to export them as JPEG. The site checks what a file really is, not its name.
- **What's kept:** each upload is turned upright, shrunk to fit within 3000 pixels, converted to standard colour and saved as a new JPEG (or WebP for PNG and WebP uploads). The original file isn't kept. Location, camera details and other hidden data are removed. Files get random names.
- **Description (alt text)** is required. Say what the photo shows, for people who can't see it.
- **The first photo is the main one.** It's shown large on the product page, the product list and the home page, and used for the link preview image. Other photos appear in a row under it. Adding the first photo replaces the placeholder; removing the last brings the placeholder back.
- **Removing a photo keeps the file**, because earlier versions in the history still use it, so *Restore as draft* brings it back. Files that no product, draft or past version uses (for example, a photo replaced before it was ever published) can be listed with `npm run db:media-unused`, and deleted with `-- --delete`.

Photos are served from `/media/…` and are included in the nightly backup (`uploads.tar.gz`), and in a restore.

### Turning on photo uploads (blake-web)

Uploads are off until `UPLOADS_PATH` is set. Add this line to `/etc/bosbrand/environment` (`sudoedit`), then restart:

```
UPLOADS_PATH=/srv/bosbrand/uploads
```
```bash
sudo systemctl restart bos-brand-site.service
```

The folder already exists, and the service is allowed to write there.

## Before the site is public

When nginx and HTTPS are added, these must all be true before `FEATURE_ADMIN` stays on:

- nginx **denies `/admin` from outside the home network** (`allow 192.168.20.0/24; deny all;` in a `location /admin` block). This becomes the main gate.
- nginx **overwrites `X-Forwarded-For`** with the real client address (`proxy_set_header X-Forwarded-For $remote_addr;`), never appending to what the visitor sent.
- The Node server **listens on loopback only**, so nginx is the only way in.
- `SITE_URL` is the `https://` address, so the session cookie is `Secure`.
- nginx allows photo uploads through: `client_max_body_size 10m;` in the `location /admin` block (its default of 1 MB would refuse most photos).

## How saves reach the public pages

Public pages are kept ready-made, so they load fast. A save marks the data behind them as out of date, and the site then rebuilds the affected pages straight away (Find Us, Delivery & pickup, recipe and product pages, the home page and the sitemap, as needed), so the change shows within a few seconds.

Rebuilds run one at a time, and **each save first waits for any rebuild still running** (at most 10 seconds) before marking its data out of date. Without that wait, a rebuild started before a quick second save could finish after it and keep the older page for up to an hour. A save may therefore take a moment longer when you save twice in a row. This relies on the site running as one server process, as it does on blake-web. See `src/lib/admin/rebuild-pages.ts`.

## Where things live

| | |
| --- | --- |
| Accounts, sessions, sign-in attempts | Tables `admin_users`, `admin_sessions`, `admin_login_attempts` (migration 2). Attempts are kept 30 days. Backed up with the rest of the database. |
| Network check | `src/proxy.ts`, `src/lib/admin/network.ts` |
| Passwords, sessions, throttling | `src/lib/admin/password.ts`, `src/lib/admin/store.ts`, `src/lib/admin/auth.ts` |
| Pages, sign-in and editing actions | `src/app/admin/` |
| Drafts, publish rules, the edit form | `src/lib/admin/product-editor.ts`, `src/lib/admin/product-form.ts` |
| Creating and deleting products | `src/lib/admin/product-create.ts`, `src/app/admin/products/create-actions.ts`, `src/app/admin/products/new/` |
| Recipes | `src/lib/admin/recipe-editor.ts`, `src/lib/db/recipe-store.ts`, `src/lib/recipes.ts`, `src/app/admin/recipes/` |
| Refreshing public pages after a save | `src/lib/admin/rebuild-pages.ts` |
| Delivery and pickup | `src/lib/admin/fulfillment-editor.ts`, `src/lib/admin/zip-areas.ts`, `src/lib/geo/`, `src/lib/db/fulfillment-store.ts`, `src/lib/delivery-settings.ts`, `src/lib/commerce/fulfillment.ts`, `src/app/admin/delivery/`, `src/components/admin/delivery/` |
| Sales log | `src/lib/admin/sales-editor.ts`, `src/lib/db/sales-store.ts`, `src/lib/commerce/sales-log.ts`, `src/app/admin/sales/` |
| Stock | `src/lib/admin/stock-editor.ts`, `src/lib/db/stock-store.ts`, `src/app/admin/stock/`, `src/components/admin/stock/` |
| Orders | `src/lib/admin/order-editor.ts`, `src/lib/admin/order-labels.ts`, `src/lib/db/order-store.ts`, `src/app/admin/orders/`, `src/components/admin/orders/` |
| Markets and dates | `src/lib/admin/market-editor.ts`, `src/lib/db/market-store.ts`, `src/lib/markets.ts`, `src/app/admin/markets/` |
| QR codes | Rules and images `src/lib/admin/qr.ts`; downloads `src/app/admin/products/[slug]/qr/route.ts`; the `/p/<code>` redirect in `src/proxy.ts` |
| Photos | Upload `src/app/admin/media/route.ts`; checking and resizing `src/lib/media/media.ts`; serving `src/app/media/[name]/route.ts`; files in `UPLOADS_PATH/media/` |
| Tests | `src/lib/admin/admin.test.ts`, `src/lib/admin/product-editor.test.ts`, `src/lib/admin/product-create.test.ts`, `src/lib/admin/qr.test.ts`, `src/lib/admin/market-editor.test.ts`, `src/lib/admin/recipe-editor.test.ts`, `src/lib/admin/sales-editor.test.ts`, `src/lib/admin/order-editor.test.ts`, `src/lib/admin/stock-editor.test.ts`, `src/lib/admin/fulfillment-editor.test.ts`, `src/lib/admin/zip-areas.test.ts`, `src/lib/admin/rebuild-pages.test.ts`, `src/lib/geo/*.test.ts`, `src/lib/media/media.test.ts`; `e2e/admin.spec.ts`, `e2e/admin-editing.spec.ts`, `e2e/admin-markets.spec.ts`, `e2e/admin-recipes.spec.ts`, `e2e/admin-sales.spec.ts`, `e2e/admin-delivery.spec.ts`, `e2e/admin-orders.spec.ts` and `e2e/admin-stock.spec.ts` run with the admin area on during `npm run test:e2e:database` |
