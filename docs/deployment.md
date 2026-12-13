# Deployment

Bo’s will run on a **single local Linux server**. The production shape is one Next.js Node process with persistent local storage, managed by systemd and placed behind a reverse proxy that terminates HTTPS. Do not expose the Next.js port directly to the internet.

The detailed rollout order is tracked in the [implementation roadmap](implementation-roadmap.md). Exact service and proxy files will be added after the server distribution, deployment user, application path and domain are known.

## Before the first deploy

1. **Deploy only `main`.** Do not build production from a working branch or a dirty checkout.
2. **Back up persistent data.** Once the product editor exists, this includes the SQLite database and uploaded media, not just the Git repository.
3. **Run the checks locally:**
   ```bash
   npm run check && npm run test:e2e
   ```

## Production layout

- Run one `next start` instance on a loopback address and an unprivileged port.
- Put a reverse proxy in front for HTTPS, request limits and slow-client protection. Preserve streaming and overwrite, rather than trust, client-supplied forwarding headers.
- Run the Node process as a dedicated unprivileged service account with no interactive login.
- Keep secrets in a root-owned environment file readable by the service account, never in Git.
- Keep the future database and uploads in a persistent data directory outside the release checkout.
- Allow graceful `SIGTERM` shutdown with at least a 30-second stop timeout so in-flight requests and Next.js `after()` work can finish.
- Back up persistent data off the machine and test restoration.

For one process on persistent disk, Next.js's default filesystem cache is sufficient. Multiple application instances would require coordinated caches, a shared database/media store and a consistent Server Action encryption key; that complexity is intentionally out of scope.

## Initial deployment

Until the repeatable deployment script and service templates are built, the underlying application commands are:

```bash
npm ci
npm run check
npm run build
HOSTNAME=127.0.0.1 PORT=3000 npm start
```

Set `SITE_URL=https://<your-domain>` before building because canonical URLs, the sitemap and social metadata use it. Leave all commerce feature flags off for the first production deployment.

## Turn on the contact form (Resend)

1. **Create a [Resend](https://resend.com) account and verify your domain.** Resend gives DNS records (SPF/DKIM) to add at your registrar. Verifying lets mail from your domain reach inboxes.
2. **Create an API key.**
3. **Set the production service variables:**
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

## Reverse-proxy requirements

- **Run a Node server.** The site isn't a static export: forms, real 404s, social images and the planned editor need it.
- **Serve only HTTPS publicly.** Redirect HTTP to HTTPS.
- **Overwrite `X-Forwarded-For` with the real client address.** The form and checkout rate limiters use it. Never append to or trust an internet-supplied value.
- **Disable response buffering for streamed application responses.** Next.js Cache Components and Suspense use streaming.
- **Set request-body limits.** Use a small default and a separate, explicit upload limit for the future admin image endpoint.
- **Do not expose port 3000 publicly.** Bind it to loopback and enforce this with the host firewall.
- **Set `BLOCK_INDEXING=true`** on any staging copy.
- **Rate limiting is counted per server instance.** This deployment deliberately uses one instance.

## Publishing content changes

Content currently lives in the code (see [Editing content](content-guide.md)), so each update follows this path until the product editor is complete:
1. Edit the file.
2. Run `npm run check`.
3. Commit and push.

Deploy the resulting `main` commit through the repeatable deployment process. Product editing will later move products and images into persistent storage; other editorial content will continue to use this workflow initially.

## After launch

- [ ] **Google Search Console:** verify the domain and submit `https://<domain>/sitemap.xml`.
- [ ] **[Rich Results Test](https://search.google.com/test/rich-results):** check the homepage and `/products/the-original`.
- [ ] **[PageSpeed Insights](https://pagespeed.web.dev/):** check the homepage, product page and Our Story.
- [ ] **Link previews:** share a link in iMessage, Facebook and Slack to see the preview card.
- [ ] **Forms:** send one real contact message and one real newsletter sign-up.
- [ ] **QA report:** work through the manual checks in [qa-report.md](qa-report.md) (screen readers, real devices).

## Rolling back

Keep the previous built release until the new release passes its health check. Roll back by stopping the service, selecting the previous release, restoring the matching database/media backup if a migration was not backward compatible, and restarting. Database migrations must have an explicit restore or rollback plan before deployment.
