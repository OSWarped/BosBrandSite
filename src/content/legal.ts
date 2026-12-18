/**
 * Legal page TEMPLATES. These are starting points for review by a qualified
 * attorney — not legal advice, and not approved for publication.
 *
 * While `approved` is false the page shows a prominent draft notice and is
 * excluded from search engines. [Bracketed text] must be completed.
 */
export type LegalDoc = {
  approved: boolean;
  title: string;
  effectiveDate: string | null;
  sections: { heading: string; body: string[] }[];
};

export const privacyPolicy: LegalDoc = {
  approved: false,
  title: "Privacy Policy",
  effectiveDate: null,
  sections: [
    {
      heading: "Who we are",
      body: [
        "This website is operated by [LLC legal name] (“Bo’s,” “we,” “us”), based in Fulshear, Texas. This policy explains what information we collect through this website and how we use it.",
      ],
    },
    {
      heading: "Information you give us",
      body: [
        "Contact form: when you send us a message, we collect your name, email address, inquiry topic, optional business name and your message, so we can reply.",
        "Email list: if you subscribe, we collect your email address and the date you subscribed, so we can send the updates you asked for. Every email includes a way to unsubscribe.",
        "Feedback: if you send us feedback, we collect what you tell us, and your name and email address only if you give them. Feedback is never published.",
        "Orders: [only once online ordering opens] when you order, we collect your name, email address, and for local delivery your address and phone number, so we can deliver or hand over your order and contact you about it. To check that a delivery address is within our delivery range, we send the street address, city and ZIP code (not your name or contact details) to the U.S. Census Bureau's free address lookup service. Payments are processed by Stripe, which receives your payment details directly; we never see or store your card number. [How long order records are kept.]",
        "Orders taken in person, by phone or by message: we record your name and what you ordered, and if you give them your phone number or email address, and for delivery your address, so we can make, hand over or deliver your order and contact you about it. Your phone number, email address and delivery address are deleted 90 days after the order is finished or cancelled; copies in our backups are overwritten as the backups are replaced. Your name, the order and the amount are kept with our sales records.",
      ],
    },
    {
      heading: "Information collected automatically",
      body: [
        "[Describe the analytics service, if any, chosen before launch, and whether it uses cookies.] Our hosting provider may also keep standard server logs (such as IP address and browser type) for security and reliability.",
      ],
    },
    {
      heading: "How we use information",
      body: [
        "We use your information to respond to inquiries, send email updates you have requested, understand how our website is used, and keep the website secure. We do not sell your personal information.",
      ],
    },
    {
      heading: "Service providers",
      body: [
        "We rely on trusted providers to run this website and deliver messages, such as our hosting provider, email delivery service and email newsletter service [list providers before launch]. [Once online ordering opens:] Payments are processed by Stripe, Inc., under its own privacy policy. The delivery area map on our Delivery & Pickup page loads map images from OpenStreetMap, which receives your device's IP address, as any website you load content from does.",
      ],
    },
    {
      heading: "Your choices",
      body: [
        "You can unsubscribe from our emails at any time using the link in any email. To ask us to access, correct or delete information you’ve given us, contact us using the details below.",
      ],
    },
    {
      heading: "Children",
      body: ["This website is not directed to children under 13, and we do not knowingly collect their personal information."],
    },
    {
      heading: "Changes",
      body: ["We may update this policy from time to time. The effective date above shows when it was last changed."],
    },
    {
      heading: "Contact us",
      body: ["Questions about this policy? Contact us through our contact page or at [business email address]."],
    },
  ],
};

export const termsAndConditions: LegalDoc = {
  approved: false,
  title: "Terms & Conditions",
  effectiveDate: null,
  sections: [
    {
      heading: "About these terms",
      body: [
        "These terms govern your use of this website, operated by [LLC legal name] (“Bo’s,” “we,” “us”). By using the website, you agree to these terms.",
      ],
    },
    {
      heading: "Product information",
      body: [
        "We work to keep product information on this website accurate, but recipes, ingredients and packaging can change. Always read the label on the jar for the most current ingredient and allergen information before use.",
      ],
    },
    {
      heading: "Recipes",
      body: [
        "Recipes are provided for inspiration. Please consider your own dietary needs and allergies, and those of anyone you’re cooking for.",
      ],
    },
    {
      heading: "Our brand and content",
      body: [
        "The Bo’s name, logos, mascot artwork, packaging, photographs and website content belong to Bo’s and may not be used without our permission.",
      ],
    },
    {
      heading: "Online orders",
      body: [
        "[Only once online ordering opens; to be reviewed by counsel.] Prices are shown in U.S. dollars and charged when you place your order. Payments are processed securely by Stripe.",
        "Bo’s currently operates under the Texas Cottage Food Law. Orders are delivered personally by Bo’s within our local delivery area, or picked up in person at the times and places shown at checkout. We do not ship orders. [What happens if a delivery or pickup is missed.]",
        "THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.",
        "[Only if discount codes are offered.] Discount codes are entered on the payment page, one per order. [Terms for codes: expiry, no cash value, and what happens to a discount when an order is refunded.]",
        "Refunds and replacements are covered by our Refund Policy.",
      ],
    },
    {
      heading: "Links to other websites",
      body: ["Links to farmers markets and other websites are provided for convenience. We are not responsible for their content."],
    },
    {
      heading: "Disclaimers and limitation of liability",
      body: ["[To be drafted by counsel.]"],
    },
    {
      heading: "Governing law",
      body: ["[To be confirmed by counsel.]"],
    },
    {
      heading: "Changes",
      body: ["We may update these terms from time to time. The effective date above shows when they were last changed."],
    },
  ],
};

/** Only published when commerce is enabled. Delivery and pickup details live on /delivery. */
export const refundPolicy: LegalDoc = {
  approved: false,
  title: "Refund Policy",
  effectiveDate: null,
  sections: [
    {
      heading: "Damaged products",
      body: ["[What to do if a jar arrives or is handed over damaged, and how soon to tell us.]"],
    },
    {
      heading: "Incorrect orders",
      body: ["[How missing or wrong items are put right.]"],
    },
    {
      heading: "Product quality concerns",
      body: [
        "[How to report a quality concern, and what information helps, such as the batch number on the jar.] You can tell us privately through our feedback form.",
      ],
    },
    {
      heading: "Refund requests",
      body: ["[When refunds are given, how to ask for one, and how long they take to reach the original payment method.]"],
    },
    {
      heading: "Replacement products",
      body: ["[When a replacement is offered instead of a refund, and how it is delivered or collected.]"],
    },
    {
      heading: "Subscription cancellations",
      body: ["[Only if subscriptions are offered: how to cancel, and what happens to an order already being prepared.]"],
    },
  ],
};
