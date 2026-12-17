# Editing content

All of the site's business content lives in plain TypeScript files in [`src/content/`](../src/content). Edit a file, check it, then publish:

```bash
npm run dev      # preview at http://localhost:3000 while you edit
npm run check    # must pass: it validates every content file
```

Committing and pushing publishes the change (see [Deployment](deployment.md)).

You don't need to know React. Copy an existing entry, change the text, and keep the punctuation (commas, quotes, brackets) intact. If something is malformed, `npm run check` and the build stop with a message naming the file and field.

## The one rule: verified or pending

Any business fact goes through one of two helpers:

```ts
price: pending("Pricing not finalized"),                      // not confirmed: never shown
price: verified({ amountCents: 1200, currency: "USD" }),      // confirmed: published
```

- **`pending(note)`:** the site shows a neutral “coming soon” in its place. The note says what is needed and feeds the [outstanding information](outstanding-information.md) list.
- **`pending(note, draft)`:** you can keep a working value. It shows **only in development**, with a red “Pending:” badge, and never on the live site.
- **`verified(value)`:** use only once Bo’s has confirmed it. For prices, ingredients, allergens and nutrition, that means it matches the printed label.

Only switch a fact to `verified` once it's true. This applies especially to:
- allergens, nutrition and ingredients, which must match the jar label;
- storage and shelf-life answers, which are food safety;
- health claims and certifications.

## Common tasks

> **Products are edited in the admin area now**, label and safety information included. Once a product has been published from `/admin`, the database is its master copy and changes to `products.ts` no longer reach the live site. See [Admin area](admin.md#editing-products). The steps below still explain what each field means. New products are created in the admin area too ([Creating products](admin.md#creating-products)); `products.ts` only seeds a fresh database.

### Set or change a price
In [`products.ts`](../src/content/products.ts), under the product's `variants`, set the price in **cents**:

```ts
price: verified({ amountCents: 1200, currency: "USD" }),   // $12.00
```

The product page shows it, and search results can show it too (the price is added to the page's structured data).

### Sell a product online
Only once online sales are switched on (see the [E-commerce roadmap](ecommerce-roadmap.md)). Under the Texas Cottage Food Law, customers must be able to read the full label information **before they pay**, so the site refuses to sell a product until all of it is confirmed. In `products.ts`:
1. `ingredients`, `allergens` and `storage`: `verified`, copied exactly from the approved label (see below). Add `crossContact` to `allergens` if the label carries an advisory.
2. `tcs: verified("non-tcs")`, once product safety validation confirms it. TCS foods can't be sold online yet.
3. `recipeVersion`: the recipe on the current label, e.g. `"2027-01"`. Each online order records it.
4. `review: { label: true, safety: true }`, once the label is approved and safety and storage requirements are established.
5. A `verified` price for the jar size.
6. `availability: "online"`.
7. In Stripe, set that price's **lookup key** to the variant's `sku` (e.g. `BOS-ORIGINAL-4OZ`).

“Add to bag” appears on the product page by itself once everything above is in place. Products sold only at markets stay `"farmers-markets"`.

Never claim a product is free of an allergen, or make health or diet claims (sugar-free, keto, gluten-free, heart healthy…), unless they've been verified.

### Set up delivery and pickup
In the admin area under **Delivery and pickup** ([Admin area](admin.md#delivery-and-pickup)); with `PRODUCT_SOURCE=files`, in [`fulfillment.ts`](../src/content/fulfillment.ts). Orders are only ever delivered by Bo’s or handed over in person; there is no shipping.
- **Order deadline:** orders for a date close at this time the day before. Nothing is offered until it is set.
- **Local delivery:** the weekdays you deliver (customers choose an actual date, with no time window), skipped dates, the ZIP codes, a plain description of the area, the fee and the minimum order. Checkout refuses any other ZIP code.
- **Pickup:** pickup places (a name, where exactly to find you, a **public** address, optionally a map pin) and dated pickups at them. Never use the family's home: the address is shown on the site.
- **Missed pickups:** your own note on what happens if a customer can't make it. Hidden while blank.

The flags `FEATURE_LOCAL_DELIVERY` and `FEATURE_LOCAL_PICKUP` must also be on. Everything shows on the [Delivery & Pickup page](../src/app/delivery/page.tsx) and at checkout.

### Jar QR codes
Each product's `qrCode` (e.g. `original`) makes a permanent short link, `yourdomain.com/p/original`, that opens the product page. Set codes and download print-ready QR images in the admin area ([QR codes](admin.md#qr-codes)); it refuses changing or reusing a code once published.

### Publish ingredients, allergens or nutrition
Also in `products.ts`, copied exactly from the final label:

```ts
ingredients: verified(["Almonds", "Cashews", "Macadamias", "Coconut", /* … in label order */]),
allergens: verified({ contains: ["Tree nuts (almonds, cashews, macadamias, coconut)"], statement: "Made in a facility that …" }),
nutrition: verified({
  servingSize: "2 tbsp (32 g)",
  servingsPerContainer: "About 3.5",
  rows: [
    { label: "Calories", amount: "200" },
    { label: "Total Fat", amount: "18 g", dailyValue: "23%" },
    // … one row per line of the panel
  ],
}),
```

The values above are **format examples only**, not Bo's data.

The matching FAQ answers in [`faq.ts`](../src/content/faq.ts) (“What ingredients are used?”, allergens) can then be switched to `verified` too.

### Add farmers market dates
On the live site, add markets and dates in the admin area ([Markets and dates](admin.md#markets-and-dates)): the database is their master copy. `markets.ts` only seeds a fresh database (`npm run db:import-products` copies it in once, while the database has no markets) and is used for local development without one.

In [`markets.ts`](../src/content/markets.ts):
1. Add the market once.
2. Add one event per date.

The file has a commented example of each.
- Dates are `YYYY-MM-DD`, and times are 24-hour Texas time (`"08:00"`, `"13:30"`).
- Past dates drop off the Find Us page automatically.
- `status: "cancelled"` shows a cancellation.
- `status: "tentative"` is shown but not announced to search engines.

### Update a recipe
On the live site, edit recipes in the admin area ([Recipes](admin.md#recipes)): the database is their master copy. `recipes.ts` only seeds a fresh database and is used for local development without one. The rules below are the same either way.

In [`recipes.ts`](../src/content/recipes.ts):
- Each ingredient line has a `name` and a `quantity`.
- A recipe shows “Full recipe coming soon” until **every** quantity, the instructions, the prep time and the servings are `verified`. Then it shows as a complete recipe and becomes eligible for Google's recipe cards (which also need a real photo).

```ts
{ name: "Blueberries", quantity: verified("1 cup frozen") },
instructions: verified(["Add everything to a blender.", "Blend until smooth."]),
prepTimeMinutes: verified(5),
servings: verified("1 smoothie"),
```

To add a recipe:
- Copy an entry and give it a unique `slug` (lowercase-with-dashes); this becomes its URL.
- Keep `status: "draft"` until it's ready.

### Add or answer an FAQ
In [`faq.ts`](../src/content/faq.ts). Only `verified` answers appear. Answers about shelf life, storage, food safety or diets must be confirmed before you verify them.

### Write the family's story
Two sections of [`story.ts`](../src/content/story.ts) are waiting for the family's own words:
- `the-family`
- `developing-the-recipe`

Replace the `pending(...)` with `verified([ "First paragraph.", "Second paragraph." ])`. Each one appears on Our Story as soon as it's verified.

### Change the announcement bar
In [`site.ts`](../src/content/site.ts), under `announcements`. Optional `startsOn` and `endsOn` dates (`YYYY-MM-DD`) schedule it; set `active: false` to hide it.

### Add contact details or social accounts
Also in `site.ts`:

```ts
legalName: verified("Exact Registered Name LLC"),
contact: { email: verified("hello@example.com"), /* … */ },
social: verified([{ network: "instagram", url: "https://www.instagram.com/…", handle: "@…" }]),
```

Once verified:
- The LLC name appears in the footer copyright and in the business details given to search engines.
- The email appears in the footer and on the Contact page.
- Social accounts are linked in the footer and given to search engines.

### Replace a placeholder photo
1. Put the original in `brand-assets/originals/`.
2. Make a web copy under `public/images/` with the command in [brand-assets/README.md](../brand-assets/README.md). The command also strips location data from the photo.
3. Replace the placeholder in the content file:

```ts
image: { kind: "image", src: "/images/ingredients/almonds.jpg", alt: "Whole almonds in a small bowl", width: 2400, height: 1600 },
```

`alt` describes the photo for people using screen readers. `width` and `height` are the web copy's pixel size.

### Approve a legal page
The Privacy Policy, Terms and Refund Policy in [`legal.ts`](../src/content/legal.ts) are **templates**. They show a red “Draft” notice and are hidden from search engines until approved. Have an attorney review them, then:
1. Fill in every `[bracketed]` placeholder.
2. Set `effectiveDate: "2027-01-15"` (the real date).
3. Set `approved: true`.

### Add a product
On the live site, use **New product** in the admin area ([Creating products](admin.md#creating-products)). For a fresh database or local development without one, copy a product in `products.ts` and give it a new `slug`. **Keep `status: "draft"`** until it's for sale: drafts never appear on the live site, in the sitemap or in search. Chocolate and cinnamon are set up this way now.

## Previewing drafts
- **Locally:** `npm run dev` shows pending draft values with a red badge. Draft products and recipes are hidden by default.
- **To show draft products and recipes:** set `PREVIEW_DRAFTS=true`. Use this only on a private preview deployment, never production.

## Brand reminders
- **Write “Bo’s”**, with a curly apostrophe (’).
- **No ™ or ® anywhere.** `npm run check` fails if either appears.
- **Red is for calls to action**, so don't use it for decoration.
