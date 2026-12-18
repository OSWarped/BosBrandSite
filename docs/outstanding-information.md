# Outstanding information

Everything Bo’s still needs to **supply, decide or approve**. Nothing here was invented: until each item arrives, the site shows a neutral “coming soon” or a labelled placeholder.

Each item names the file it goes in (see [Editing content](content-guide.md)) and what it unlocks. To regenerate the content part of this list, run the audit in [`src/lib/content-audit.ts`](../src/lib/content-audit.ts) over the content.

**Legend:** 🔴 needed before public launch · 🟡 strongly recommended for launch · ⚪ can follow later

## 1. Business details: [`site.ts`](../src/content/site.ts)

| | Item | Unlocks |
| --- | --- | --- |
| 🔴 | **Exact registered LLC name** | Footer copyright, Privacy Policy and Terms, and the business details given to search engines. Also required for Stripe in Phase 2. |
| 🔴 | **Public business email address** | Shown in the footer and on Contact. |
| ⚪ | Business phone | Optional |
| ⚪ | Mailing address | Optional; may be needed for email-marketing compliance (CAN-SPAM requires a postal address in marketing emails) |
| 🟡 | **Social media accounts** (URL + handle for each) | Footer links; linked for search engines |

## 2. The Original: [`products.ts`](../src/content/products.ts)

All of these must match the **printed jar label** exactly.

| | Item | Unlocks |
| --- | --- | --- |
| 🔴 | **Allergen statement** | The product page shows a temporary line meanwhile (“Made with almonds, cashews, macadamias and coconut… always check the jar label”), plus the allergens FAQ |
| 🔴 | **Full ingredient list, in label order** | Product page and the ingredients FAQ. The internal draft is almonds, cashews, macadamias, coconut, chia seeds, flax seeds, salt: please confirm. |
| 🟡 | **Nutrition Facts panel** | The product page's Nutrition Facts table |
| 🟡 | **Price** (at markets, and later online) | Product page; price in Google results |
| 🟡 | **Storage guidance** and **shelf life** | The storage FAQ (food-safety information, never guessed) |
| 🟡 | **Oil separation**: does it separate, and should it be stirred? | That FAQ |

## 3. Recipes: entered in the admin area

A recipe shows “Full recipe coming soon” until **all** of its details below are approved. Enter them yourself under **Recipes** in the admin area ([Recipes](admin.md#recipes)); its list shows what each recipe still needs.

| | Recipe | Still needed |
| --- | --- | --- |
| 🟡 | Blueberry Muffin Smoothie | Quantities for all 5 ingredients, steps, prep time, servings |
| 🟡 | Chocolate Nut Butter Smoothie | Ingredient list with quantities, steps, prep time, servings |
| 🟡 | Nut Butter Yogurt Bowl | Ingredient list with quantities, steps, prep time, servings |

## 4. Photography: [`brand-assets/`](../brand-assets/README.md)

Currently shown as labelled placeholders.

| | Photo | Where |
| --- | --- | --- |
| 🟡 | **Farmers market booth**, landscape | Find Us page |
| 🟡 | **The three recipes**, each ideally with a jar of The Original | Recipe pages (Google's recipe cards also need a photo) |
| 🟡 | **Food photos for the homepage**: Bo’s in use, e.g. a smoothie, protein bites, cookies, a snack plate. Three or four, matching in style | The homepage “Blend It. Snack It. Bake It.” band, which is text only until then (no placeholders on the homepage) |
| ⚪ | **More jar photos**: other angles, or the jar in a kitchen setting | Uploaded in the admin area; extra photos show under the main one on the product page |
| ⚪ | Family or kitchen photo | Our Story, optional |
| ⚪ | **Fully vector version of the full primary logo** | `01_Full_Primary_Logo.svg` has a bitmap of Bo embedded in it (245 KB), which slows Our Story. A vector export from the designer would be far smaller. |

## 5. Our Story: [`story.ts`](../src/content/story.ts)

Written from Blake’s own account (2026-12-15): how it started, giving it a go, and Bo (named after Bo Wallace). Nothing outstanding. A new section can be added as pending; it stays hidden until it's approved.

- ⚪ **Check against the label:** Our Story says the recipe stayed simple “for anyone who’d rather skip the additives”. Once the ingredient list is final, make sure it bears that out.

## 6. Where to find you: [`markets.ts`](../src/content/markets.ts)

| | Item | Unlocks |
| --- | --- | --- |
| 🟡 | **Farmers markets**: name, street address, regular schedule, website | Find Us page, which shows “dates coming soon” until then |
| 🟡 | **Market dates**: date, start and end time, status | Upcoming dates (also announced to Google as events) |
| ⚪ | Retail partners, if any: name, address, website | The “Retail partners” section on Find Us |

## 7. Legal: [`legal.ts`](../src/content/legal.ts)

| | Item |
| --- | --- |
| 🔴 | **Attorney review of the Privacy Policy and Terms & Conditions.** They are templates: fill every `[bracketed]` gap, then set the effective date and `approved: true`. Until then they show a “Draft” notice and are hidden from search engines. |
| 🔴 | **Name the email, newsletter and analytics services** in the Privacy Policy once they're chosen (section 8). |
| 🟡 | **Review the new Privacy Policy line on orders taken by hand** (name and order kept; phone, email and delivery address deleted 90 days after the order is finished or cancelled). Change the 90 days if you or your attorney want a different period: it is `CONTACT_DAYS` in `src/lib/db/order-store.ts`. |
| ⚪ | Delivery & Pickup and Refund Policy wording: only needed for Phase 2 online sales. |

## 8. Accounts and decisions

| | Decision | Notes |
| --- | --- | --- |
| 🔴 | **Domain name** | Connected in Vercel; see [Deployment](deployment.md) |
| 🔴 | **Hosting**: Vercel (recommended) or another Node host | Check Vercel's plan terms for commercial use |
| 🔴 | **Contact form email**: a Resend account, plus DNS records on the domain | Without it, the form shows “not accepting messages yet” |
| 🔴 | **Inbox that receives contact messages** | `CONTACT_TO_EMAIL` |
| 🟡 | **Newsletter provider**: Mailchimp, Klaviyo, Kit or Resend | One real test sign-up before launch |
| ⚪ | Analytics: Vercel, Plausible or GA4 (GA4 uses cookies) | Must be named in the Privacy Policy |
| 🟡 | **An admin account for each person taking orders** (for example Laura) | Added on blake-web with `npm run db:admin -- add <username>`; they type their own password at the hidden prompt. See [Admin area](admin.md#accounts) |

## 9. Copy that needs your approval

I wrote this wording during the build from the brief. It's marked as confirmed so the site can render, but **Bo’s should read and approve every word** before launch:

- **Homepage** ([`home.ts`](../src/content/home.ts)): the hero buttons, the recipes band and Blake’s story. Kept deliberately short (about 80 words); details live on their own pages.
- **Product descriptions** ([`products.ts`](../src/content/products.ts)), including “The Original began in a family kitchen in Fulshear, Texas”. Please confirm that description is accurate.
- **Our Story** ([`story.ts`](../src/content/story.ts)): “It started in a family kitchen”, “Meet Bo” and “What’s next”.
- **Ingredient flavor notes** ([`ingredients.ts`](../src/content/ingredients.ts)), e.g. “Rich and buttery”.
- **The three published FAQ answers** ([`faq.ts`](../src/content/faq.ts)).
- **Image descriptions** (`alt` text) for the jar and for Bo's photo.
- **Ordering wording** (Phase 2): the delivery and pickup text in [`CheckoutForm.tsx`](../src/components/commerce/CheckoutForm.tsx) and [`fulfillment.ts`](../src/content/fulfillment.ts) (there are no pickup places until you add them), the [order page](../src/app/order/confirmed/page.tsx), the [feedback form](../src/components/forms/FeedbackForm.tsx), and the new FAQ answer “Do you ship?”.

## 10. Before selling online (Phase 2)

Not needed for launch. These come first when online sales are planned (see the [E-commerce roadmap](ecommerce-roadmap.md)):

- [ ] **Confirm which Texas and federal rules apply** to selling Bo’s products online. That means how the product is produced (for example, under cottage food rules or as a licensed food manufacturer), labeling, permitted fulfillment methods and the inflation-adjusted annual sales limit for the launch year. Confirm with the appropriate agencies or a food-law advisor. Only then set `REGULATORY_CONFIRMED=true`.
- [ ] **Sales tax:** confirm how sales tax applies (a Texas sales tax permit, and whether the product is taxable) with the Texas Comptroller or an accountant.
- [ ] **Online prices, local delivery and pickup** (entered in the admin area under Delivery and pickup): the order deadline, delivery days, delivery range (base and miles), ZIP codes, area description, fee and minimum order; pickup places and dates; what happens to a missed pickup; and a returns/refund policy.
- [ ] **Packaging for personal delivery and pickup:** confirm that it protects the product from contamination and Texas heat. Conventional carrier shipping stays off in cottage mode.
- [ ] **Stripe:** the account is already tied to the LLC's bank account. Confirm the business details in Stripe match the LLC's legal name.
- [ ] **Stripe setup** (test mode first, then live): a Price per SKU with the SKU as its lookup key, the order webhook endpoint and its signing secret, and optionally Stripe Tax. See [Environment](environment.md#stripe).
- [ ] **Resend:** verify the sending domain, so order confirmations reach customers' inboxes. Choose the inbox that receives orders (`CONTACT_TO_EMAIL`).
- [ ] **Discount codes** (optional, `FEATURE_DISCOUNT_CODES`): whether to offer them, and their terms for the Terms of Use (expiry, no cash value, refunds of discounted orders).
- [ ] **Order email wording** ([`order-notifications.ts`](../src/lib/commerce/order-notifications.ts)): the customer confirmation text.
- [ ] **Cottage food details** (see [Regulatory compliance](regulatory-compliance.md)):
  - delivery days, ZIP codes, area description, fee and minimum order; pickup places and dates (admin area);
  - for The Original: confirmed ingredients, allergens (and any cross-contact advisory), storage instructions, non-TCS confirmation, recipe version, and label and safety sign-off;
  - DSHS registration number (or the label address), and this year's sales outside the website;
  - the refund policy text;
  - the owner's accredited food handler certificate.

## When chocolate and cinnamon are ready

Each needs the same set as The Original: name, description, ingredients, allergens, nutrition, price, a jar photo and a release date. Until then they stay as drafts and never appear on the site.
