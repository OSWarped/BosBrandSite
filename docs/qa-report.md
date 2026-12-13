# QA report: Stage 8

Date: December 12, 2026 · Branch: `site-build` · Build: production (`next build && next start`)

## Summary

The site passes every automated check across six browser profiles. QA found and fixed four real defects (listed below). The remaining items need a person, a real device or the live domain.

| Area | Result |
| --- | --- |
| Accessibility (axe: WCAG 2.0/2.1/2.2 A and AA, plus best practices) | 0 violations on all 12 pages, at 1280 px and 320 px |
| Keyboard | Visible focus on every control; skip link; menu traps focus, closes with Escape, returns focus |
| Reflow (WCAG 1.4.10) | No sideways scrolling on any page at 320 px |
| Reduced motion | All animations off when the visitor asks for reduced motion |
| Browsers | Chrome, Android (Pixel 7), Safari desktop, iPhone 14, iPad, Firefox: all pass |
| Forms | Validation, errors, success, honeypot, too-fast resend, and sending with JavaScript off |
| Links | Every internal link on every page resolves; every page title is unique |
| Content integrity | No pending facts, draft badges, "TODO", ™ or ® on any production page |
| Security headers | CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS |
| Dependencies | `npm audit`: 0 vulnerabilities |

## Performance

Measured on a throttled mobile profile (Pixel 7, ~1.6 Mbps, 150 ms latency, 4× CPU slowdown), production build on a local machine:

| Page | Largest Contentful Paint | Layout shift | Transfer |
| --- | --- | --- | --- |
| Home | 2.6 s | 0 | ~400 KB |
| The Original | 2.5 s | 0 | ~400 KB |
| Our Story | 3.2 s | 0 | ~535 KB |
| Recipes | 1.1 s | 0 | ~310 KB |

Google's thresholds are LCP ≤ 2.5 s ("good") and ≤ 4 s ("needs improvement"), measured on real visitors. A CDN (e.g. Vercel) usually does better than this test.

- **Our Story** is slowest because its largest element is `01_Full_Primary_Logo.svg` (245 KB). The SVG has a bitmap of Bo embedded in it. **Recommendation:** ask the designer for a fully vector version of the full primary logo. That would likely be about a tenth of the size. The site keeps using the supplied file until then.
- **Jar photo:** `the-original-4oz.png` is 2.6 MB as supplied. Visitors never download it: Next.js serves AVIF/WebP copies (about 97 KB on a phone). A truly lossless recompression only saves about 10%, so the supplied file is unchanged.

## Defects found and fixed

1. **Safari blocked all scripts and fonts on plain-http sites.** The CSP `upgrade-insecure-requests` directive made Safari fetch `http://localhost` assets over https. The directive is now sent only when the site is served over https.
2. **Mobile menu lost keyboard focus on close in Safari.** Safari doesn't focus a button when it's clicked, so closing the menu dropped focus to the top of the page. Focus now returns to the menu button.
3. **Recipe search ignored text typed before the page finished loading.** On a slow phone the text stayed in the box but the list didn't filter. It now filters by whatever is already typed.
4. **Forms could silently discard real messages.** Submissions with no timestamp (JavaScript off), from a tab open over 24 hours, or faster than 3 seconds (browser autofill) got a fake "Thank you!" and were dropped.
   - Now only the honeypot is discarded silently.
   - A too-fast submission is asked to send again, and its text is kept.
   - Visitors without JavaScript and long-open tabs go through normally.

Also fixed:

- Two copy issues: the footer tagline wrapping as "Long / on Flavor.", and the punctuation around the quoted tagline on the homepage and Our Story.

## Known limitations

- **CSP allows inline scripts.** Next.js needs them on prerendered pages. A nonce-based policy would force every page to render per request. The policy still blocks framing, plugins, foreign form targets and unknown script origins. Next.js's experimental hash-based (SRI) option could tighten this later.
- **Rate limiting is per server instance and in memory.** Its visitor key comes from `X-Forwarded-For`. Vercel overwrites that header, so it can't be spoofed there. On other hosts, confirm the proxy does the same.
- **Playwright's WebKit on Windows** has two quirks:
  - It can't send Safari's Option+Tab, so the skip-link test focuses the link directly on WebKit. Tab order is covered in Chrome and Firefox.
  - It occasionally crashes mid-run, so the Safari, iPhone and iPad profiles retry a failed test up to twice. A real defect fails every attempt.

## Manual checks still needed

These need a person, a real device or the live domain:

- [ ] **Screen readers:** VoiceOver on a real iPhone and on a Mac; NVDA or JAWS on Windows. Cover the homepage, the mobile menu, the contact form (errors and success) and recipe search.
- [ ] **Real devices:** a real iPhone and an Android phone on cellular, including tapping every button and link.
- [ ] **200% browser zoom** on desktop. Reflow at 320 px is automated, but zoom is worth a look.
- [ ] **After deployment:**
  - Lighthouse / PageSpeed Insights on the live URL.
  - Google Rich Results Test on the homepage and product page.
  - Share a link on Facebook, iMessage and Slack to see the preview card.
  - Submit `sitemap.xml` in Google Search Console.
- [ ] **Email:** once a provider is chosen, send a real contact message and a real newsletter sign-up, and confirm delivery (and double opt-in, if used).
- [ ] **Copy review by the owner:** all wording I wrote must be approved before launch, especially the story copy ("family kitchen") and the ingredient flavor notes.

## How to rerun

```bash
npm run check              # lint, typecheck, unit tests
npm run test:e2e           # Chrome desktop + Android
npx playwright install     # once, for the next command
npm run test:e2e:browsers  # adds Safari, iPhone, iPad and Firefox
```
