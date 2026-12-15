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

async function signIn(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const status = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const wcag = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;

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
  // The publish action rebuilds the page in the background; allow it a few seconds.
  await expect
    .poll(async () => (await (await request.get("/products/the-original")).text()).includes(marker), { timeout: 10_000 })
    .toBe(true);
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
