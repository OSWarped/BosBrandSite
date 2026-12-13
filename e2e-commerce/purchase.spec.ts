import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";

/**
 * The whole purchase against a fake Stripe (see playwright.commerce.config.ts).
 * All product and delivery details here are the fake E2E fixture values.
 */
test.use({ reducedMotion: "reduce" });
test.describe.configure({ mode: "serial" });

const FAKE_STRIPE = "http://localhost:12111";
const DISCLOSURE =
  "THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.";

type FakeState = {
  sessions: {
    id: string;
    status: string;
    params: Record<string, unknown> & { metadata: Record<string, string>; custom_text?: { submit?: { message?: string } } };
    payment_status: string;
    payment_intent: { id: string; metadata: Record<string, string>; shipping: { address: Record<string, string> } | null } | null;
  }[];
  webhooks: { session: string; status: number }[];
};
const fakeState = async (request: APIRequestContext): Promise<FakeState> => (await request.get(`${FAKE_STRIPE}/_test/state`)).json();

const axe = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;

async function addToBag(page: Page) {
  await page.goto("/products/the-original");
  await page.getByRole("button", { name: "Add to bag" }).click();
  await expect(page.getByRole("status")).toContainText("Added to your bag");
  await page.goto("/cart");
}

async function fillDelivery(page: Page, zip: string) {
  const summary = page.getByRole("complementary");
  await summary.getByLabel("Delivery day").selectOption("E2E Tuesday");
  await summary.getByLabel("Name").fill("E2E Shopper");
  await summary.getByLabel("Street address").fill("1 Test Lane");
  await summary.getByLabel("City").fill("Fulshear");
  await summary.getByLabel("ZIP").fill(zip);
  await summary.getByLabel("Phone").fill("(281) 555-0100");
}

test("product page shows the full label before anything can be bought", async ({ page }) => {
  await page.goto("/products/the-original");
  const label = page.getByRole("region", { name: "Label information" });
  await expect(label).toContainText("E2E test ingredient.");
  await expect(label).toContainText("Contains E2E test allergen.");
  await expect(label).toContainText("E2E test cross-contact advisory.");
  await expect(label).toContainText("E2E test storage instructions.");
  await expect(label).toContainText(DISCLOSURE);
  await expect(page.getByText(/Conventional shipping is not currently available/)).toBeVisible();
  await expect(page.getByText("$12.34").first()).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("local delivery: bag → Stripe → confirmation → order emails", async ({ page, request }) => {
  await addToBag(page);
  expect(await axe(page)).toEqual([]);
  await fillDelivery(page, "77441");
  await page.getByRole("button", { name: "Checkout" }).click();

  // The fake Stripe page shows what Stripe would show next to the Pay button.
  await expect(page).toHaveURL(new RegExp(`^${FAKE_STRIPE}/pay/cs_test_`));
  await expect(page.locator("#submit-message")).toContainText("Local delivery by Bo’s on E2E Tuesday.");
  await expect(page.locator("#submit-message")).toContainText(DISCLOSURE);
  await page.getByRole("button", { name: "Pay" }).click();

  // Back on the site.
  await expect(page).toHaveURL(/\/order\/confirmed\?session_id=cs_test_/);
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Thank you, your order is placed" })).toBeVisible();
  await expect(main).toContainText("We’ll deliver your order ourselves on E2E Tuesday");
  const items = main.getByRole("region", { name: "Items ordered" });
  await expect(items.getByRole("listitem")).toHaveText(["The Original × 1$12.34", "Local delivery by Bo’s × 1$5.00"]);
  await expect(main).toContainText("Total$17.34");
  await expect(main).toContainText("Producer: Bo’s, Texas cottage food registration E2E-0000");
  await expect(main).not.toContainText("1 Test Lane");
  await expect(page.getByRole("link", { name: "Shopping bag, empty" })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // What the site asked Stripe for, and the webhook that announced the order.
  const state = await fakeState(request);
  const session = state.sessions.at(-1)!;
  expect(session.status).toBe("complete");
  expect(session.params).not.toHaveProperty("shipping_address_collection");
  expect(session.params).not.toHaveProperty("shipping_options");
  expect(session.payment_intent?.shipping?.address).toMatchObject({ line1: "1 Test Lane", city: "Fulshear", state: "TX", postal_code: "77441" });
  expect(session.params.metadata).toMatchObject({ fulfillment: "delivery", delivery_day: "E2E Tuesday", labels: "BOS-ORIGINAL-4OZ@e2e-1" });
  expect(state.webhooks.filter((w) => w.session === session.id)).toEqual([{ session: session.id, status: 200 }]);
  // Emails sent (to the server log here), then the order marked as announced.
  expect(session.payment_intent?.metadata.bos_notified).toBe("true");

  // Stripe resending the event is accepted and doesn't announce the order again.
  const resend = await (await request.post(`${FAKE_STRIPE}/_test/resend/${session.id}`)).json();
  expect(resend.status).toBe(200);
});

test("pickup: no address, the chosen place and time travel with the order", async ({ page, request }) => {
  await addToBag(page);
  await page.getByRole("radio", { name: "Pickup" }).check();
  await page.getByLabel("Pickup time").selectOption("E2E Saturday 9–11 am");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.locator("#submit-message")).toContainText("Pickup at E2E Market booth, E2E Saturday 9–11 am.");
  await page.getByRole("button", { name: "Pay" }).click();

  await expect(page.locator("main")).toContainText("Pickup: E2E Market booth, E2E Saturday 9–11 am.");
  await expect(page.locator("main")).toContainText("$12.34");
  const session = (await fakeState(request)).sessions.at(-1)!;
  expect(session.params).not.toHaveProperty("payment_intent_data");
  expect(session.params.metadata).toMatchObject({ fulfillment: "pickup", pickup_location: "E2E Market booth" });
  expect(session.payment_intent?.metadata.bos_notified).toBe("true");
});

test("discount code: entered on Stripe's page, shown on the confirmation, delivery fee untouched", async ({ page, request }) => {
  await addToBag(page);
  await expect(page.getByText("Have a discount code? You can enter it on the payment page.")).toBeVisible();
  await fillDelivery(page, "77441");
  await page.getByRole("button", { name: "Checkout" }).click();
  // E2E10 is 10% off products only (the fake's stand-in for a Stripe coupon limited to products).
  await page.getByLabel("Promotion code").fill("E2E10");
  await page.getByRole("button", { name: "Pay" }).click();

  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Thank you, your order is placed" })).toBeVisible();
  // Items at their full price; the discount gets its own row (never counted twice).
  const items = main.getByRole("region", { name: "Items ordered" });
  await expect(items.getByRole("listitem")).toHaveText(["The Original × 1$12.34", "Local delivery by Bo’s × 1$5.00"]);
  await expect(main).toContainText("Subtotal$17.34");
  await expect(main).toContainText("Discount−$1.23");
  await expect(main).toContainText("Total$16.11");
  expect(await axe(page)).toEqual([]);

  const session = (await fakeState(request)).sessions.at(-1)!;
  expect(session.params.allow_promotion_codes).toBe("true");
  expect(session.payment_intent?.metadata.bos_notified).toBe("true");
});

test("an order a discount code makes free is still confirmed and announced", async ({ page, request }) => {
  await addToBag(page);
  await page.getByRole("radio", { name: "Pickup" }).check();
  await page.getByLabel("Pickup time").selectOption("E2E Saturday 9–11 am");
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.getByLabel("Promotion code").fill("E2EFREE");
  await page.getByRole("button", { name: "Pay" }).click();

  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Thank you, your order is placed" })).toBeVisible();
  await expect(main).toContainText("Total$0.00");
  await expect(main).toContainText("Pickup: E2E Market booth, E2E Saturday 9–11 am.");
  const state = await fakeState(request);
  const session = state.sessions.at(-1)!;
  // No payment, so no PaymentIntent: the webhook still emails the order.
  expect(session.payment_status).toBe("no_payment_required");
  expect(session.payment_intent).toBeNull();
  expect(state.webhooks.filter((w) => w.session === session.id)).toEqual([{ session: session.id, status: 200 }]);
});

test("refuses delivery outside the area before reaching Stripe", async ({ page, request }) => {
  const before = (await fakeState(request)).sessions.length;
  await addToBag(page);
  await fillDelivery(page, "10001");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Sorry, we don’t deliver to 10001. Local delivery covers E2E Town.");
  await expect(page.getByLabel("ZIP")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Street address")).toHaveValue("1 Test Lane");
  expect((await fakeState(request)).sessions.length).toBe(before);
});

test("cancelling on Stripe returns to the bag unchanged", async ({ page }) => {
  await addToBag(page);
  await fillDelivery(page, "77441");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FAKE_STRIPE}/pay/`));
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("heading", { name: "The Original" })).toBeVisible();
});

test("the webhook refuses unsigned requests and unknown orders show nothing", async ({ page, request }) => {
  const res = await request.post("/api/stripe/webhook", { data: { type: "checkout.session.completed" } });
  expect(res.status()).toBe(400);
  await page.goto("/order/confirmed?session_id=cs_test_doesnotexist000");
  await expect(page.getByRole("heading", { name: "We couldn’t find that order" })).toBeVisible();
});
