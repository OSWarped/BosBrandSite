# Deployment

Bo’s will run on the existing **`blake-web` Linux server** (`192.168.20.68` on the LAN). The production shape is one Next.js Node process with persistent local storage, managed by systemd and placed behind the server's existing nginx reverse proxy, with Certbot-managed HTTPS. Do not expose the Next.js port directly to the internet.

The detailed rollout order is tracked in the [implementation roadmap](implementation-roadmap.md). The deployment follows the host's established conventions: dedicated service users, applications under `/srv`, systemd services, isolated nginx virtual hosts and webroot Certbot issuance. The Bo’s domain is still needed before the final virtual host can be activated.

Until then, the staging deployment is LAN-only at `http://192.168.20.68:3010`. It does not use nginx or modify router forwarding. The admin area is off unless switched on, and then reachable from the home network only (see [Admin area](admin.md)). `BLOCK_INDEXING=true` keeps this temporary URL out of search results.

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
- [`deploy/systemd/backup-data.sh`](../deploy/systemd/backup-data.sh), run nightly by `bos-brand-backup.timer`: consistent SQLite and upload backups, checked, with retention;
- [`deploy/systemd/restore-data.sh`](../deploy/systemd/restore-data.sh): checks a backup, and with `--apply` restores it, keeping the current data aside;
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

**Open the port to the home network.** blake-web runs the ufw firewall, and the scripts never change firewall rules. Without this rule the site answers only on the server itself, and other computers time out (“took too long to respond”):

```bash
sudo ufw allow from 192.168.20.0/24 to any port 3010 proto tcp comment 'Bo’s site (LAN)'
```

Allow only the home network, never `Anywhere`, and keep port 3010 out of the router's port forwarding.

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

**Nightly backups** run at about 03:30 server time through `bos-brand-backup.timer`, installed and switched on by `install-host.sh`. They run [`backup-data.sh`](../deploy/systemd/backup-data.sh) as `bosbrand`, which:
- copies the database with SQLite's online backup (safe while the site runs) and checks the copy's integrity;
- archives `/srv/bosbrand/uploads`;
- writes `SHA256SUMS` with names relative to the backup folder, so `sha256sum --check SHA256SUMS` works in any copy.

Each backup is a folder `bosbrand-<UTC time>`. It's written as `.partial` and renamed only when complete, so an interrupted backup is never kept. The newest 30 are kept.

**Where backups go:** for now, `/var/backups/bosbrand` on the server's own disk, outside `/srv/bosbrand`. That protects against bad edits, a bad deployment and a damaged database file, but **not against the server's disk failing**. The plan is an external drive; until then, copy backups off the server now and then.

Useful commands:

```bash
systemctl list-timers bos-brand-backup.timer          # when it runs next
sudo systemctl start bos-brand-backup.service         # back up now
journalctl -u bos-brand-backup.service -n 20 --no-pager
sudo ls -1 /var/backups/bosbrand
```

**Moving backups to an external drive:**
1. Mount it permanently by UUID, with `nofail` so the server still boots without it, e.g. at `/mnt/bos-backup`. Create a folder on it owned by `bosbrand`.
2. Run `sudo systemctl edit bos-brand-backup.service` and add:
   ```ini
   [Service]
   ExecStart=
   ExecStart=/srv/bosbrand/app/deploy/systemd/backup-data.sh /mnt/bos-backup/bosbrand --keep 30 --require-mount
   ReadWritePaths=/mnt/bos-backup/bosbrand
   ```
   `--require-mount` makes the backup fail if the drive isn't mounted, instead of quietly writing to the server's own disk.
3. Run `sudo systemctl start bos-brand-backup.service` and check the journal.

**Restoring** uses [`restore-data.sh`](../deploy/systemd/restore-data.sh):

```bash
# Check a backup and see what a restore would do (changes nothing):
sudo /srv/bosbrand/app/deploy/systemd/restore-data.sh /var/backups/bosbrand/bosbrand-<time>
# Restore it:
sudo /srv/bosbrand/app/deploy/systemd/restore-data.sh /var/backups/bosbrand/bosbrand-<time> --apply
```

The check verifies the checksums and the database's integrity, and shows its schema version and product count. `--apply`:
1. stops the site;
2. moves the current data and uploads aside to `*.before-restore-<time>` (nothing is deleted);
3. puts the backup in place, owned by `bosbrand`;
4. starts the site and checks `/api/health`.

A backup from before a migration restores into a database with an older schema. Run the migrate step from [Database](database.md) afterwards if the site reports it needs one.

**Before product editing goes live:** run the check on a real backup and complete one practice restore (`--apply`, then confirm the pages).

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
- **Overwrite `X-Forwarded-For` with the real client address.** The form and checkout rate limiters and the admin network check use it.
- **Deny `/admin` from outside the home network.** See [Admin area](admin.md#before-the-site-is-public). Never append to or trust an internet-supplied value.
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
