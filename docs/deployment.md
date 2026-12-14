# Deployment

Bo’s will run on the existing **`blake-web` Linux server** (`192.168.20.68` on the LAN). The production shape is one Next.js Node process with persistent local storage, managed by systemd and placed behind the server's existing nginx reverse proxy, with Certbot-managed HTTPS. Do not expose the Next.js port directly to the internet.

The detailed rollout order is tracked in the [implementation roadmap](implementation-roadmap.md). The deployment follows the host's established conventions: dedicated service users, applications under `/srv`, systemd services, isolated nginx virtual hosts and webroot Certbot issuance. The Bo’s domain is still needed before the final virtual host can be activated.

Until then, the staging deployment is LAN-only at `http://192.168.20.68:3010`. It does not use nginx, modify router forwarding or expose an admin area. `BLOCK_INDEXING=true` keeps this temporary URL out of search results.

## Before the first deploy

1. **Deploy only `main`.** Do not build production from a working branch or a dirty checkout.
2. **Back up persistent data.** Once the product editor exists, this includes the SQLite database and uploaded media, not just the Git repository.
3. **Run the checks locally:**
   ```bash
   npm run check && npm run test:e2e
   ```

## Production layout

- Preserve the existing `blakemilam.com` and `blakdusttriviahost.com` nginx sites. Bo’s gets a separate site file, certificate and loopback backend port.
- Run one `next start` instance on a loopback address and an unprivileged port.
- Put a reverse proxy in front for HTTPS, request limits and slow-client protection. Preserve streaming and overwrite, rather than trust, client-supplied forwarding headers.
- Run the Node process as a dedicated unprivileged service account with no interactive login.
- Keep secrets in a root-owned environment file readable by the service account, never in Git.
- Keep the future database and uploads in a persistent data directory outside the release checkout.
- Allow graceful `SIGTERM` shutdown with at least a 30-second stop timeout so in-flight requests and Next.js `after()` work can finish.
- Back up persistent data off the machine and test restoration.

The application path is `/srv/bosbrand/app`. Runtime data lives in `/srv/bosbrand/data` and uploaded product photos in `/srv/bosbrand/uploads`, outside the application release contents so deployments and rollbacks cannot overwrite them.

The repository contains:

- [`deploy/systemd/bos-brand-site.service`](../deploy/systemd/bos-brand-site.service): the LAN-only service on port 3010;
- [`deploy/environment.production.example`](../deploy/environment.production.example): safe initial settings with commerce and indexing off;
- [`deploy/systemd/install-host.sh`](../deploy/systemd/install-host.sh): creates the isolated account/directories and installs the unit;
- [`deploy/systemd/deploy-release.sh`](../deploy/systemd/deploy-release.sh): builds an immutable release, switches it atomically and verifies health;
- [`deploy/systemd/rollback-release.sh`](../deploy/systemd/rollback-release.sh): selects a previous healthy build;
- [`deploy/systemd/backup-data.sh`](../deploy/systemd/backup-data.sh): consistent SQLite and upload backups to a supplied off-app destination;
- `/api/health`: a non-cacheable process health check.

The service runs as the dedicated `bosbrand` account, matching the isolation used by the existing portfolio and trivia services. Its filesystem protections allow writes only to Next.js's caches (`.next/cache`, and `.next/server/app` and `.next/server/route-cache`, where regenerated pages are saved), future database storage and future uploads. Compiled server code stays read-only.

**Node.js:** Bo’s runs on its own Node 24.14.0 (LTS) at `/opt/bosbrand/node`, installed by `install-host.sh` from nodejs.org and checked against a SHA-256 pinned in the script. The server's system Node (20.19.2, used by the portfolio and trivia apps) is not changed. Node 20 is too old for the test suite (Vitest needs 22.12 or newer) and no longer receives security fixes. To move to a newer Node 24 release, update `node_version` and both checksums in the installer, rerun it with `--apply`, then deploy.

For one process on persistent disk, Next.js's default filesystem cache is sufficient. Multiple application instances would require coordinated caches, a shared database/media store and a consistent Server Action encryption key; that complexity is intentionally out of scope.

## Install the LAN service

The scripts do nothing without an explicit `--apply`. On `blake-web`, from a clean `main` checkout:

```bash
cd /path/to/BosBrandSite
sudo deploy/systemd/install-host.sh          # describes changes only
sudo deploy/systemd/install-host.sh --apply
sudoedit /etc/bosbrand/environment           # review; keep commerce off
sudo deploy/systemd/deploy-release.sh --apply
curl --fail http://192.168.20.68:3010/api/health
```

The installer preserves an existing environment file and never starts the service. The deployer accepts only a clean `main` checkout, runs `npm ci`, all checks and a production build as `bosbrand` with Bo’s Node 24, then atomically switches `/srv/bosbrand/app`. It enables/starts the service only after the build succeeds. A failed health check restores the prior release automatically.

For the interim deployment, `SITE_URL=http://192.168.20.68:3010` and `BLOCK_INDEXING=true`. Once a domain exists, switch to its HTTPS URL and rebuild because canonical URLs, the sitemap and social metadata use this setting. Leave all commerce feature flags off for the first deployment.

Useful operations:

```bash
systemctl status bos-brand-site.service
journalctl -u bos-brand-site.service -n 100 --no-pager
ls -1 /srv/bosbrand/releases
sudo deploy/systemd/rollback-release.sh <12-character-release-id> --apply
```

Do not manually edit a release directory. A new deployment creates a new one.

## Backup and restore

The backup destination is an operator choice and must be outside `/srv/bosbrand`; use a mounted external disk or remote filesystem. Before editable products go live, select that destination, schedule this command and perform a restore rehearsal:

```bash
sudo -u bosbrand deploy/systemd/backup-data.sh /mnt/off-host-backups
```

The script uses SQLite's online backup operation when the database exists, archives uploads, and writes SHA-256 checksums with names relative to the backup folder, so `sha256sum --check SHA256SUMS` works from inside any copy of it. A backup is not complete until it exists off the server.

Restore is deliberately manual until the database schema exists: stop the service, verify `SHA256SUMS`, preserve the current data, restore the database and uploads with `bosbrand:bosbrand` ownership, start the service, then check `/api/health` and product pages. The eventual database migration stage must add a version-aware restore test before it can be considered complete.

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
- **Do not expose the eventual backend port publicly.** It will bind to loopback once nginx is used. The temporary port 3010 binds to the LAN address only and must not be forwarded by the router.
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

Code releases remain under `/srv/bosbrand/releases`. Use `rollback-release.sh` to atomically select one and verify its health. Once database migrations exist, code rollback is safe only when the older release supports the current schema; otherwise stop the service and restore the matching database/media backup first. Every schema migration must state its rollback or restore requirement.
