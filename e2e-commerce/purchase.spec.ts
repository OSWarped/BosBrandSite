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

/** A date `days` from today in Texas, as the site writes it: "Saturday, January 16". */
const longDate = (days: number) => {
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + days * 86_400_000));
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
};
/** The fixture's pickup (src/content/fixtures/e2e.ts): three days out, 9–11 am. */
const PICKUP = `E2E Market booth, ${longDate(3)}, 9 am – 11 am`;

/** Fills in a delivery for the first date on offer, and returns that date as shown. */
async function fillDelivery(page: Page, zip: string, street = "1 Test Lane"): Promise<string> {
  const summary = page.getByRole("complementary");
  const day = summary.getByLabel("Delivery date");
  const label = (await day.locator("option").nth(1).textContent()) ?? "";
  await day.selectOption({ index: 1 });
  await summary.getByLabel("Name").fill("E2E Shopper");
  await summary.getByLabel("Street address").fill(street);
  await summary.getByLabel("City").fill("Fulshear");
  await summary.getByLabel("ZIP").fill(zip);
  await summary.getByLabel("Phone").fill("(281) 555-0100");
  return label;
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

test("the Delivery & pickup page lists the dates on offer and each pickup's place", async ({ page }) => {
  await page.goto("/delivery");
  const main = page.locator("main");
  await expect(main).toContainText("We deliver orders ourselves to E2E Town");
  await expect(main).toContainText("ZIP codes: 77441, within 15 miles of us.");
  // The covered ZIP code's outline is drawn; the base and range circle never are.
  const map = main.locator(`[data-map="delivery-area"]`);
  await expect(map.locator("path")).toHaveCount(1);
  await expect(map.locator("circle")).toHaveCount(0);
  await expect(main).toContainText("Order by 11:59 pm the day before.");
  await expect(main).toContainText(longDate(1));
  await expect(main).toContainText(`${longDate(3)}, 9 am – 11 am`);
  await expect(main).toContainText("E2E test pickup location.");
  await expect(main.getByRole("link", { name: "Open E2E Market booth in Maps" })).toBeVisible();
  await expect(main).toContainText("If you can’t make your pickup: E2E missed pickup note.");
  expect(await axe(page)).toEqual([]);
});

test("local delivery: bag → Stripe → confirmation → order emails", async ({ page, request }) => {
  await addToBag(page);
  expect(await axe(page)).toEqual([]);
  const day = await fillDelivery(page, "77441");
  // Every day is a delivery day in the fixture, and orders close at 11:59 pm the day before: tomorrow is first.
  expect(day).toBe(longDate(1));
  await page.getByRole("button", { name: "Checkout" }).click();

  // The fake Stripe page shows what Stripe would show next to the Pay button.
  await expect(page).toHaveURL(new RegExp(`^${FAKE_STRIPE}/pay/cs_test_`));
  await expect(page.locator("#submit-message")).toContainText(`Local delivery by Bo’s on ${day}.`);
  await expect(page.locator("#submit-message")).toContainText(DISCLOSURE);
  await page.getByRole("button", { name: "Pay" }).click();

  // Back on the site.
  await expect(page).toHaveURL(/\/order\/confirmed\?session_id=cs_test_/);
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Thank you, your order is placed" })).toBeVisible();
  await expect(main).toContainText(`We’ll deliver your order ourselves on ${day}`);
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
  // GEO_LOOKUP=fake puts this address about 0.1 miles from the fixture's base.
  expect(session.params.metadata).toMatchObject({ fulfillment: "delivery", delivery_day: day, delivery_distance: "0.1 miles", labels: "BOS-ORIGINAL-4OZ@e2e-1" });
  expect(state.webhooks.filter((w) => w.session === session.id)).toEqual([{ session: session.id, status: 200 }]);
  // Emails sent (to the server log here), then the order marked as announced.
  expect(session.payment_intent?.metadata.bos_notified).toBe("true");

  // Stripe resending the event is accepted and doesn't announce the order again.
  const resend = await (await request.post(`${FAKE_STRIPE}/_test/resend/${session.id}`)).json();
  expect(resend.status).toBe(200);
});

test("pickup: no address, the chosen place and date travel with the order", async ({ page, request }) => {
  await addToBag(page);
  await page.getByRole("radio", { name: "Pickup" }).check();
  const choice = page.getByRole("radio", { name: new RegExp(`${longDate(3)}.*E2E Market booth.*1 E2E Street`) });
  await expect(choice).toBeChecked();
  await expect(page.getByRole("link", { name: "Open E2E Market booth in Maps" })).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=29.693100%2C-95.898700",
  );
  await expect(page.getByText("E2E missed pickup note.")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.locator("#submit-message")).toContainText(`Pickup at ${PICKUP}.`);
  await page.getByRole("button", { name: "Pay" }).click();

  const main = page.locator("main");
  await expect(main).toContainText(`Pickup: ${PICKUP}.`);
  await expect(main).toContainText("1 E2E Street, Fulshear, TX 77441");
  await expect(main).toContainText("E2E test pickup location.");
  await expect(main).toContainText("If you can’t make it: E2E missed pickup note.");
  await expect(main.getByRole("link", { name: "Open in Maps" })).toBeVisible();
  await expect(main).toContainText("$12.34");
  expect(await axe(page)).toEqual([]);
  const session = (await fakeState(request)).sessions.at(-1)!;
  expect(session.params).not.toHaveProperty("payment_intent_data");
  expect(session.params.metadata).toMatchObject({
    fulfillment: "pickup",
    pickup_location: "E2E Market booth",
    pickup_address: "1 E2E Street, Fulshear, TX 77441",
    pickup_missed: "E2E missed pickup note.",
  });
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
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.getByLabel("Promotion code").fill("E2EFREE");
  await page.getByRole("button", { name: "Pay" }).click();

  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Thank you, your order is placed" })).toBeVisible();
  await expect(main).toContainText("Total$0.00");
  await expect(main).toContainText(`Pickup: ${PICKUP}.`);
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

test("refuses an address beyond the delivery range, even in a covered ZIP code", async ({ page, request }) => {
  const before = (await fakeState(request)).sessions.length;
  await addToBag(page);
  // GEO_LOOKUP=fake places house number 999 far away.
  await fillDelivery(page, "77441", "999 Far Road");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Local delivery reaches 15 miles.");
  await expect(page.getByLabel("Street address")).toHaveAttribute("aria-invalid", "true");
  expect((await fakeState(request)).sessions.length).toBe(before);
});

test("an address the lookup can't find goes through by ZIP code, marked not checked", async ({ page, request }) => {
  await addToBag(page);
  // GEO_LOOKUP=fake finds no match for house number 404.
  await fillDelivery(page, "77441", "404 Lost Lane");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FAKE_STRIPE}/pay/cs_test_`));
  const session = (await fakeState(request)).sessions.at(-1)!;
  expect(session.params.metadata).toMatchObject({ fulfillment: "delivery", delivery_distance: "not checked" });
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
