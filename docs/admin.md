# Admin area

`/admin` is where Bo’s manages products: sign in, edit a product as a draft, preview it, and publish it. Label and safety information (ingredients, allergens, nutrition, storage, recipe version, sign-offs) can't be edited here yet: that's the next stage (see [Implementation roadmap](implementation-roadmap.md), Priority 3). Photos come after that.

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

What you can edit: name, category, short description, description (blank line between paragraphs), suggested uses, whether it's shown on the site, availability, featured ingredients, related recipes, search title and description, and for each size its label, net weight and price. You can add a size but not remove one (past orders refer to it). The web address (slug) and QR code never change here: printed jars point to them.

**Prices:** a price is either *confirmed* (shown on the site) or *not confirmed yet*, with a note saying what's needed. While not confirmed, any amount you enter is kept as a working figure and never shown.

**Publishing refuses** anything that breaks the content rules, and lists the reasons. A to-do list on the edit page shows them before you try:
- a product that is *coming soon* can't be shown on the site;
- *available online* needs complete, approved label information and a confirmed price (and online sales stay off anyway until commerce is switched on);
- SKUs must be unique, and featured ingredients and related recipes must exist;
- if the live product changed after your draft started (say, a restore or an import), publishing is refused rather than quietly undoing that change.

**History:** every publish is recorded with who, when and the note. *Restore as draft* turns any earlier version into the draft, ready to preview and publish. Nothing is ever deleted from the history.

**The database is now the master copy** of any product you publish: see [Database](database.md). Back up after important edits until the external backup drive is attached.

## Before the site is public

When nginx and HTTPS are added, these must all be true before `FEATURE_ADMIN` stays on:

- nginx **denies `/admin` from outside the home network** (`allow 192.168.20.0/24; deny all;` in a `location /admin` block). This becomes the main gate.
- nginx **overwrites `X-Forwarded-For`** with the real client address (`proxy_set_header X-Forwarded-For $remote_addr;`), never appending to what the visitor sent.
- The Node server **listens on loopback only**, so nginx is the only way in.
- `SITE_URL` is the `https://` address, so the session cookie is `Secure`.

## Where things live

| | |
| --- | --- |
| Accounts, sessions, sign-in attempts | Tables `admin_users`, `admin_sessions`, `admin_login_attempts` (migration 2). Attempts are kept 30 days. Backed up with the rest of the database. |
| Network check | `src/proxy.ts`, `src/lib/admin/network.ts` |
| Passwords, sessions, throttling | `src/lib/admin/password.ts`, `src/lib/admin/store.ts`, `src/lib/admin/auth.ts` |
| Pages, sign-in and editing actions | `src/app/admin/` |
| Drafts, publish rules, the edit form | `src/lib/admin/product-editor.ts`, `src/lib/admin/product-form.ts` |
| Tests | `src/lib/admin/admin.test.ts`, `src/lib/admin/product-editor.test.ts`; `e2e/admin.spec.ts` and `e2e/admin-editing.spec.ts` run with the admin area on during `npm run test:e2e:database` |
