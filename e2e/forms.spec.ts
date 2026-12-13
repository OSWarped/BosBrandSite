import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * The test server runs with CONTACT_EMAIL_PROVIDER=log and NEWSLETTER_PROVIDER=log
 * (see playwright.config.ts), so submissions are validated end-to-end and
 * printed to the server log instead of being sent anywhere.
 */
test.use({ reducedMotion: "reduce" });

/** Forms reject anything submitted faster than a person could (3 s). */
const waitLikeAHuman = (page: Page) => page.waitForTimeout(3200);

test.describe("contact form", () => {
  test("shows accessible field errors, keeps input, then sends", async ({ page }) => {
    await page.goto("/contact");
    const form = page.getByRole("main");
    await form.getByLabel("Your name").fill("Jane Doe");
    await form.getByLabel("Email").fill("not-an-email");
    await form.getByLabel("Message").fill("Hi");
    await waitLikeAHuman(page);
    await form.getByRole("button", { name: "Send message" }).click();

    await expect(form.getByRole("alert").first()).toContainText("Please check the highlighted fields.");
    await expect(form.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByText("Please enter a valid email address.")).toBeVisible();
    await expect(form.getByText("Please choose a topic.")).toBeVisible();
    await expect(form.getByLabel("Your name")).toHaveValue("Jane Doe");
    await expect(form.getByLabel("Email")).toBeFocused();

    const results = await new AxeBuilder({ page }).include("main form").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations).toEqual([]);

    await form.getByLabel("Email").fill("jane@example.com");
    await form.getByLabel("What’s this about?").selectOption("wholesale");
    await form.getByLabel("Message").fill("We'd love to carry Bo's in our shop.");
    await form.getByRole("button", { name: "Send message" }).click();

    const status = form.getByRole("status");
    await expect(status).toContainText("Thank you!");
    await expect(status).toBeFocused();
  });

  test("quietly discards a bot-filled honeypot", async ({ page }) => {
    await page.goto("/contact");
    const form = page.getByRole("main");
    await form.getByLabel("Your name").fill("Bot");
    await form.getByLabel("Email").fill("bot@example.com");
    await form.getByLabel("What’s this about?").selectOption("general");
    await form.getByLabel("Message").fill("Buy cheap things at spam dot example");
    await form.locator('input[name="website"]').fill("https://spam.example", { force: true });
    await waitLikeAHuman(page);
    await form.getByRole("button", { name: "Send message" }).click();
    // Looks like success to the bot; the server logs and drops it.
    await expect(form.getByRole("status")).toContainText("Thank you!");
  });

  test("asks a too-quick sender to resend instead of dropping the message", async ({ page }) => {
    await page.goto("/contact");
    const form = page.getByRole("main");
    await form.getByLabel("Your name").fill("Jane Doe");
    await form.getByLabel("Email").fill("jane@example.com");
    await form.getByLabel("What’s this about?").selectOption("general");
    await form.getByLabel("Message").fill("Autofilled and sent straight away.");
    await form.getByRole("button", { name: "Send message" }).click();

    await expect(form.getByRole("alert").first()).toContainText("Please check your details, then send again.");
    await expect(form.getByLabel("Message")).toHaveValue("Autofilled and sent straight away.");

    await waitLikeAHuman(page);
    await form.getByRole("button", { name: "Send message" }).click();
    await expect(form.getByRole("status")).toContainText("Thank you!");
  });
});

test.describe("newsletter", () => {
  test("validates and subscribes from the homepage section", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("section", { has: page.getByRole("heading", { name: "Good Things Are Spreading." }) });
    const email = section.getByLabel("Email address");

    await email.fill("nope");
    await waitLikeAHuman(page);
    await section.getByRole("button", { name: "Subscribe" }).click();
    await expect(section.getByRole("alert")).toContainText("valid email");
    await expect(email).toBeFocused();

    await email.fill("fan@example.com");
    await section.getByRole("button", { name: "Subscribe" }).click();
    await expect(section.getByRole("status")).toContainText("Thanks for subscribing!");
  });

  test("footer sign-up includes consent and privacy link", async ({ page }) => {
    await page.goto("/faq");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByText(/agree to receive marketing emails/)).toBeVisible();
    await expect(footer.getByRole("link", { name: "Privacy Policy" }).first()).toHaveAttribute("href", "/privacy");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test.skip(({ isMobile }) => isMobile, "desktop only");

  test("the contact form still sends", async ({ page }) => {
    await page.goto("/contact");
    const form = page.getByRole("main");
    await form.getByLabel("Your name").fill("Jane Doe");
    await form.getByLabel("Email").fill("jane@example.com");
    await form.getByLabel("What’s this about?").selectOption("general");
    await form.getByLabel("Message").fill("Sent from a browser with scripts turned off.");
    await form.getByRole("button", { name: "Send message" }).click();
    await expect(form.getByRole("status")).toContainText("Thank you!");
  });
});

test.describe("feedback form", () => {
  test("preselects the product from the link, validates, then sends privately", async ({ page }) => {
    await page.goto("/feedback?product=the-original");
    const form = page.getByRole("main");
    await expect(form.getByLabel("Product")).toHaveValue("the-original");

    await form.getByLabel("Your feedback").fill("Too short");
    await waitLikeAHuman(page);
    await form.getByRole("button", { name: "Send feedback" }).click();
    await expect(form.getByText("Please choose a topic.")).toBeVisible();

    await form.getByLabel("What’s this about?").selectOption("food-safety");
    await form.getByLabel("Batch number").fill("B-12");
    await form.getByRole("radio", { name: "4 out of 5" }).check();
    await form.getByLabel("Your feedback").fill("The jar lid was loose when we opened it.");
    await waitLikeAHuman(page);
    await form.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.getByRole("status")).toContainText("Thank you!");
  });
});
