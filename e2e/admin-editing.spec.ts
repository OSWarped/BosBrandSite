import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

/**
 * Editing a product end to end: validation, draft, preview, publish, the
 * public page updating, and restoring the earlier version. It changes The
 * Original, so it runs on its own, after the other browser tests:
 * scripts/e2e-database.mjs sets E2E_ADMIN_EDITING=1 for that run only.
 */
const username = process.env.E2E_ADMIN_USERNAME!;
const password = process.env.E2E_ADMIN_PASSWORD!;

test.skip(process.env.E2E_ADMIN_EDITING !== "1", "run with npm run test:e2e:database");
test.describe.configure({ mode: "serial" });
// No fade-ins, so the accessibility checks see the finished page.
test.use({ reducedMotion: "reduce" });

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
/** Accessibility problems on the page. Waits for the title first: after an in-app link it arrives just after the content. */
const wcag = async (page: Page) => {
  await expect(page).toHaveTitle(/\S/);
  return (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
};

test("edit, preview, publish and restore a product", async ({ page, request }) => {
  const marker = `Edited by the browser test ${Date.now()}.`;
  await signIn(page);
  await page.getByRole("link", { name: "The Original" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/the-original$/);
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();
  expect(await wcag(page)).toEqual([]);

  // Invalid input is explained and nothing is saved.
  await page.getByLabel("Name", { exact: true }).fill("");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Name is required.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();

  // A coming-soon product can't be shown: saved as a draft, refused at publish.
  await page.getByLabel("Name", { exact: true }).fill("The Original");
  await page.getByLabel("Availability").selectOption("coming-soon");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(alert(page, "The draft wasn’t published.")).toContainText("coming soon can’t be shown");
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();

  // A real edit: saved as a draft, the live page unchanged.
  const description = page.getByLabel("Description", { exact: true });
  await description.fill(`${await description.inputValue()}\n\n${marker}`);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Draft", exact: true })).toBeVisible();
  expect(await wcag(page)).toEqual([]);
  expect(await (await request.get("/products/the-original")).text()).not.toContain(marker);

  // The preview shows it.
  await page.getByRole("link", { name: "Preview" }).click();
  await expect(page.getByText("Preview of the draft: not published.")).toBeVisible();
  await expect(page.getByText(marker, { exact: true })).toBeVisible();
  expect(await wcag(page)).toEqual([]);
  await page.getByRole("link", { name: "Back to editing" }).click();

  // Publishing updates the public page within seconds.
  await page.getByLabel("Note for the history").fill("Browser test edit");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();
  await expect(page.getByText("Browser test edit")).toBeVisible();
  // The publish action rebuilds the page in the background: it shows the change within a few
  // seconds (a visit in the same instant can still get the old copy once), and then keeps it.
  await expect
    .poll(async () => (await (await request.get("/products/the-original")).text()).includes(marker), { timeout: 10_000 })
    .toBe(true);
  await expect(async () => {
    await page.goto("/products/the-original");
    await expect(page.getByText(marker, { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.waitForTimeout(3000);
  await page.goto("/products/the-original");
  await expect(page.getByText(marker, { exact: true })).toBeVisible();

  // Restore the version before the edit, and publish it.
  await page.goto("/admin/products/the-original");
  await page.getByRole("button", { name: /^Restore as draft: the version from/ }).first().click();
  await expect(status(page, "That version is now the draft.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect
    .poll(async () => (await (await request.get("/products/the-original")).text()).includes(marker), { timeout: 10_000 })
    .toBe(false);
  await page.goto("/products/the-original");
  await expect(page.getByRole("heading", { level: 1, name: "The Original" })).toBeVisible();
});

test("label facts, sign-offs and the allergen reminder", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/products/the-original");
  const signOffs = page.getByRole("region", { name: "Sign-offs" });
  await expect(signOffs.getByText(/Label approval needs these confirmed first/)).toBeVisible();

  const confirm = (fact: string) => page.getByRole("group", { name: `${fact}: status` }).getByLabel("Confirmed", { exact: true }).check();
  await page.locator("#ingredients").fill("Almonds\nCashews\nMacadamia nuts\nCoconut\nSesame seeds");
  await confirm("Ingredients");
  await page.locator("#allergensContains").fill("Almonds\nCashews\nMacadamia nuts\nCoconut");
  await confirm("Allergens");
  await page.locator("#storage").fill("Store in a cool, dry place.");
  await confirm("Storage instructions");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();

  // A prompt, not a rule.
  await expect(signOffs.getByText(/mention “Sesame seeds”/)).toBeVisible();
  expect(await wcag(page)).toEqual([]);

  // Approval needs the box ticked.
  await signOffs.getByRole("button", { name: "Give label approval" }).click();
  await expect(signOffs.getByRole("button", { name: "Withdraw label approval" })).toHaveCount(0);
  await signOffs.getByLabel(/I’ve checked every label fact/).check();
  await signOffs.getByRole("button", { name: "Give label approval" }).click();
  await expect(status(page, "Label approval given on the draft.")).toBeVisible();
  await expect(signOffs.getByRole("button", { name: "Withdraw label approval" })).toBeVisible();

  // Changing a label fact clears it.
  await page.locator("#ingredients").fill("Almonds\nCashews\nMacadamia nuts\nCoconut");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Label approval was cleared because the facts it covers changed.")).toBeVisible();
  await expect(signOffs.getByRole("button", { name: "Give label approval" })).toBeVisible();
  await expect(signOffs.getByText(/mention “Sesame seeds”/)).toHaveCount(0);

  // Leave The Original as it was.
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();
});

test("upload, describe, reorder, publish and remove photos", async ({ page, request }) => {
  const sharp = (await import("sharp")).default;
  const photo = (colour: string) => sharp({ create: { width: 800, height: 1000, channels: 3, background: colour } }).jpeg().toBuffer();
  const alt = (n: string) => photos.getByRole("group", { name: n }).getByLabel("Description (alt text)");
  await signIn(page);
  await page.goto("/admin/products/the-original");
  const photos = page.getByRole("region", { name: "Photos" });
  await expect(photos.getByRole("group", { name: "Photo 1 (main)" })).toBeVisible();

  // A file that only pretends to be a photo is refused.
  await photos.locator("#photo-file").setInputFiles({ name: "jar.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not really a photo") });
  await photos.locator("#photo-alt").fill("A jar");
  await photos.getByRole("button", { name: "Upload photo" }).click();
  await expect(alert(page, /isn’t a photo this site can use/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();

  // Two real photos, added after the jar photo.
  await photos.locator("#photo-file").setInputFiles({ name: "front.jpg", mimeType: "image/jpeg", buffer: await photo("#c99a48") });
  await photos.locator("#photo-alt").fill("Browser test photo: the front of the jar");
  await photos.getByRole("button", { name: "Upload photo" }).click();
  await expect(status(page, "Photo added to the draft.")).toBeVisible();
  await expect(alt("Photo 2")).toHaveValue("Browser test photo: the front of the jar");
  await photos.locator("#photo-file").setInputFiles({ name: "side.jpg", mimeType: "image/jpeg", buffer: await photo("#071628") });
  await photos.locator("#photo-alt").fill("Browser test photo: the side of the jar");
  await photos.getByRole("button", { name: "Upload photo" }).click();
  await expect(alt("Photo 3")).toHaveValue("Browser test photo: the side of the jar");
  await expect(page.getByRole("heading", { name: "Draft", exact: true })).toBeVisible();
  expect(await wcag(page)).toEqual([]);

  // Reorder, and edit a description.
  await photos.getByRole("group", { name: "Photo 3" }).getByRole("button", { name: "Move up" }).click();
  await expect(status(page, "Photo moved.")).toBeVisible();
  await expect(alt("Photo 2")).toHaveValue("Browser test photo: the side of the jar");
  await alt("Photo 3").fill("Browser test photo: the front of the jar, label facing");
  await photos.getByRole("group", { name: "Photo 3" }).getByRole("button", { name: "Save description" }).click();
  await expect(status(page, "Description saved in the draft.")).toBeVisible();

  // Publish: the public page shows them, served from /media.
  await page.getByLabel("Note for the history").fill("Browser test photos");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect
    .poll(async () => (await (await request.get("/products/the-original")).text()).includes("label facing"), { timeout: 10_000 })
    .toBe(true);
  await page.goto("/products/the-original");
  const more = page.getByRole("list", { name: "More photos of The Original" });
  const side = more.getByRole("img", { name: "Browser test photo: the side of the jar" });
  await expect(side).toBeVisible();
  await expect(more.getByRole("img", { name: "Browser test photo: the front of the jar, label facing" })).toBeVisible();
  await expect.poll(() => side.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await wcag(page)).toEqual([]);
  const html = await (await request.get("/products/the-original")).text();
  const src = html.match(/\/media\/[a-f0-9]{32}\.(?:jpg|webp)/)?.[0];
  expect(src).toBeTruthy();
  const media = await request.get(src!);
  expect(media.status()).toBe(200);
  expect(media.headers()["content-type"]).toMatch(/^image\/(jpeg|webp)$/);
  expect((await request.get("/media/not-a-photo.jpg")).status()).toBe(404);

  // Removing a photo changes only the draft.
  await page.goto("/admin/products/the-original");
  await photos.getByRole("group", { name: "Photo 2" }).getByRole("button", { name: "Remove" }).click();
  await expect(status(page, "Photo removed from the draft.")).toBeVisible();
  await expect(photos.getByRole("group", { name: "Photo 3" })).toHaveCount(0);
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(page.getByRole("heading", { name: "No draft" })).toBeVisible();

  // Leave The Original as it was: restore the version before the photos.
  await page.getByRole("button", { name: /^Restore as draft: the version from/ }).first().click();
  await expect(status(page, "That version is now the draft.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect
    .poll(async () => (await (await request.get("/products/the-original")).text()).includes("Browser test photo"), { timeout: 10_000 })
    .toBe(false);
});

test("create, publish, hide and delete products", async ({ page, request }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const name = `Test Butter ${stamp}`;
  const slug = `test-butter-${stamp}`;
  await signIn(page);
  await page.getByRole("link", { name: "New product" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/new$/);
  expect(await wcag(page)).toEqual([]);

  // Mistakes are explained and nothing is created.
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByLabel("Web address").fill("the-original");
  await page.getByLabel("Net weight in grams").fill("0");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(alert(page, "Some fields need attention.")).toBeVisible();
  await expect(page.getByText("Another product already uses this web address.")).toBeVisible();
  await expect(page.getByText("Enter the net weight in grams, e.g. 113.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(name);
  expect(await wcag(page)).toEqual([]);

  // Created from a copy: hidden, coming soon, at a fixed address.
  await page.getByLabel("Web address").fill("");
  await page.getByLabel("Net weight in grams").fill("113");
  await page.getByLabel("Start from").selectOption({ label: "A copy of The Original" });
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/products/${slug}\\?created=1$`));
  await expect(status(page, "Created.")).toBeVisible();
  await expect(page.getByLabel("Availability")).toHaveValue("coming-soon");
  await expect(page.getByRole("heading", { name: "Delete" })).toBeVisible();
  expect(await wcag(page)).toEqual([]);
  expect((await request.get(`/products/${slug}`)).status()).toBe(404);

  // Filled in, shown and published: it appears on the site.
  await page.getByLabel("Short description", { exact: true }).fill("A product made by the browser test.");
  await page.getByLabel("Description", { exact: true }).fill(`Made by the browser test ${stamp}.`);
  await page.getByLabel("Shown", { exact: true }).check();
  await page.getByLabel("Availability").selectOption("farmers-markets");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await page.getByLabel("Note for the history").fill("Browser test: new product");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  // Once on the site, it can only be hidden or discontinued.
  await expect(page.getByRole("heading", { name: "Delete" })).toHaveCount(0);

  const has = async (path: string, text: string) => (await (await request.get(path)).text()).includes(text);
  await expect.poll(() => has("/products", name), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => has("/sitemap.xml", `/products/${slug}`), { timeout: 10_000 }).toBe(true);
  // Two products on sale: the homepage shows them side by side.
  await expect.poll(() => has("/", "Find Your Favorite."), { timeout: 10_000 }).toBe(true);
  await page.goto(`/products/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  expect(await wcag(page)).toEqual([]);

  // Hidden again, so the rest of the site is as it was.
  await page.goto(`/admin/products/${slug}`);
  await page.getByLabel("Hidden", { exact: true }).check();
  await page.getByLabel("Availability").selectOption("discontinued");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await page.getByLabel("Note for the history").fill("Browser test: hidden again");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect.poll(() => has("/products", name), { timeout: 10_000 }).toBe(false);
  await expect.poll(() => has("/", "Find Your Favorite."), { timeout: 10_000 }).toBe(false);
  expect((await request.get(`/products/${slug}`)).status()).toBe(404);

  // A product that was never published can be deleted; its address stays taken.
  const second = `Throwaway ${stamp}`;
  await page.goto("/admin/products/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(second);
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(status(page, "Created.")).toBeVisible();
  await page.getByRole("button", { name: "Delete product" }).click();
  await expect(alert(page, "Tick the box to confirm.")).toBeVisible();
  await page.getByLabel(/^Delete Throwaway/).check();
  await page.getByRole("button", { name: "Delete product" }).click();
  await expect(page).toHaveURL(/\/admin\?deleted=/);
  await expect(status(page, `Deleted ${second}.`)).toBeVisible();
  await expect(page.getByRole("link", { name: second })).toHaveCount(0);
  await page.getByRole("link", { name: "New product" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(second);
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page.getByText("This web address was used by a product that was deleted. Choose another.")).toBeVisible();
});

test("give a product a QR code, publish it, and keep it permanent", async ({ page, request }) => {
  test.setTimeout(90_000);
  const stamp = Date.now();
  const name = `QR Butter ${stamp}`;
  const code = `qr-${stamp}`;
  const has = async (path: string, text: string) => (await (await request.get(path)).text()).includes(text);
  await signIn(page);
  await page.getByRole("link", { name: "New product" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(status(page, "Created.")).toBeVisible();
  const slug = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByText("No QR code yet.")).toBeVisible();
  const field = page.getByRole("textbox", { name: "QR code" });
  await expect(field).toHaveValue(slug);

  // A code another product has is refused.
  await field.fill("original");
  await page.getByRole("button", { name: "Save QR code" }).click();
  await expect(alert(page, "Another product already has this QR code.")).toBeVisible();

  // Saved in the draft, with a preview; not live yet.
  await field.fill(code);
  await page.getByRole("button", { name: "Save QR code" }).click();
  await expect(status(page, "QR code saved in the draft.")).toBeVisible();
  await expect(page.getByText(`${code} is in the draft.`)).toBeVisible();
  await expect(page.getByRole("img", { name: new RegExp(`QR code for .*/p/${code}$`) })).toBeVisible();
  expect((await request.get(`/p/${code}`, { maxRedirects: 0 })).status()).toBe(404);
  expect(await wcag(page)).toEqual([]);

  // Filled in, shown and published: the short link opens the product page.
  await page.getByLabel("Short description", { exact: true }).fill("A product made by the browser test.");
  await page.getByLabel("Description", { exact: true }).fill(`Made by the browser test ${stamp}.`);
  await page.getByRole("radio", { name: "Shown", exact: true }).check();
  await page.getByLabel("Availability").selectOption("farmers-markets");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect(page.getByText("It’s permanent and can’t be changed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save QR code" })).toHaveCount(0);
  const redirect = await request.get(`/p/${code}`, { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
  expect(redirect.headers().location).toMatch(new RegExp(`/products/${slug}$`));
  expect(await wcag(page)).toEqual([]);

  // The test site's address is localhost, so printing is refused, on the page and at the download link.
  await expect(page.getByRole("note").filter({ hasText: "Not ready to print." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download SVG" })).toHaveCount(0);
  const download = await page.request.get(`/admin/products/${slug}/qr?format=svg`);
  expect(download.status()).toBe(409);
  expect(await download.text()).toContain("Set the public https:// address before printing QR codes.");
  expect((await request.get(`/admin/products/${slug}/qr?format=svg`)).status()).toBe(401);

  // Hidden again: the code stays, the link shows "not found".
  await page.getByRole("radio", { name: "Hidden", exact: true }).check();
  await page.getByLabel("Availability").selectOption("discontinued");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(status(page, "Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(status(page, "Published.")).toBeVisible();
  await expect(page.getByText("While the product is hidden, the link shows “page not found”.")).toBeVisible();
  await expect.poll(async () => (await request.get(`/p/${code}`, { maxRedirects: 0 })).status(), { timeout: 10_000 }).toBe(404);
  await expect.poll(() => has("/products", name), { timeout: 10_000 }).toBe(false);
});
