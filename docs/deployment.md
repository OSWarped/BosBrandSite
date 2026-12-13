# Deployment

The recommended host is **[Vercel](https://vercel.com)**, the makers of Next.js. Everything here works on its free Hobby plan to start. Check Vercel's current plan terms for commercial use: a business site may need the Pro plan.

## Before the first deploy

1. **Merge the work into `main`.** All the build work is on the `site-build` branch, so open a pull request into `main` and merge it. `main` is what production deploys from.
2. **Push the repository to GitHub** (or GitLab or Bitbucket) if it isn't there yet.
3. **Run the checks locally:**
   ```bash
   npm run check && npm run test:e2e
   ```

## Deploy on Vercel

1. **Create the project.** In Vercel, choose **Add New → Project** and import the repository. Vercel detects Next.js, so leave the build settings at their defaults.
2. **Add environment variables** under **Settings → Environment Variables**. See [environment.md](environment.md) for each one. At minimum, for **Production**:
   - `SITE_URL` = `https://<your domain>`
   - Leave the forms at `none` until a provider is set up (next section).
   - Leave every `FEATURE_*` flag unset.
3. **Deploy.** Every later push to `main` redeploys production automatically. Every other branch and pull request gets its own **preview URL**, which search engines are kept out of automatically.
4. **Connect your domain** under **Settings → Domains**. Add it, then create the DNS records Vercel shows at your domain registrar. Vercel issues the https certificate itself.
5. **Redeploy** once the domain works, so `SITE_URL` is baked into the sitemap, canonical links and social images.

## Turn on the contact form (Resend)

1. **Create a [Resend](https://resend.com) account and verify your domain.** Resend gives DNS records (SPF/DKIM) to add at your registrar. Verifying lets mail from your domain reach inboxes.
2. **Create an API key.**
3. **Set the Production variables in Vercel:**
   ```
   CONTACT_EMAIL_PROVIDER=resend
   RESEND_API_KEY=<key>
   CONTACT_TO_EMAIL=<inbox that should receive messages>
   CONTACT_FROM_EMAIL=Bo’s Website <web@yourdomain.com>
   ```
4. **Redeploy, then send yourself a test message** from the live Contact page.

## Turn on the newsletter

1. **Choose a provider:** Mailchimp, Klaviyo, Kit or Resend.
2. **Set the variables:** `NEWSLETTER_PROVIDER`, `NEWSLETTER_API_KEY` and `NEWSLETTER_LIST_ID`.
3. **Redeploy and test with a real address.** See the note in [environment.md](environment.md): each connection needs one real test before launch.
4. **Update the Privacy Policy** to name the provider.

## Other hosts

Any host that runs Node.js 20.9 or newer works:

```bash
npm ci
SITE_URL=https://example.com npm run build
npm start          # listens on PORT, default 3000
```

Requirements:

- **It must run a Node server.** The site isn't a static export: forms, real 404s and social images all need the server.
- **Serve it over https.** Put a proxy in front that **overwrites** `X-Forwarded-For` with the visitor's real IP. The form rate limiter relies on that header.
- **Set `BLOCK_INDEXING=true`** on any staging copy.
- **Rate limiting is counted per server instance.** That's fine for one instance; with several, see the note in `src/lib/forms/spam.ts`.

## Publishing content changes

Content lives in the code (see [Editing content](content-guide.md)), so each update follows the same path:
1. Edit the file.
2. Run `npm run check`.
3. Commit and push.

Vercel rebuilds automatically. Pushing a branch first gives you a preview URL to check before merging.

## After launch

- [ ] **Google Search Console:** verify the domain and submit `https://<domain>/sitemap.xml`.
- [ ] **[Rich Results Test](https://search.google.com/test/rich-results):** check the homepage and `/products/the-original`.
- [ ] **[PageSpeed Insights](https://pagespeed.web.dev/):** check the homepage, product page and Our Story.
- [ ] **Link previews:** share a link in iMessage, Facebook and Slack to see the preview card.
- [ ] **Forms:** send one real contact message and one real newsletter sign-up.
- [ ] **QA report:** work through the manual checks in [qa-report.md](qa-report.md) (screen readers, real devices).

## Rolling back

In Vercel, go to **Deployments**, open any earlier deployment, and choose **Promote to Production**. It takes seconds and needs no code change.
