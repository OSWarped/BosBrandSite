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
        "We rely on trusted providers to run this website and deliver messages, such as our hosting provider, email delivery service and email newsletter service [list providers before launch]. If online ordering is introduced, payments will be processed by our payment processor, and we will update this policy at that time.",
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

/** Only published when commerce is enabled. */
export const shippingAndReturns: LegalDoc = {
  approved: false,
  title: "Shipping & Returns",
  effectiveDate: null,
  sections: [
    {
      heading: "Shipping",
      body: ["[Shipping areas, carriers, timing and costs, once confirmed with applicable regulations.]"],
    },
    {
      heading: "Local pickup",
      body: ["[Pickup locations, hours and instructions, if offered.]"],
    },
    {
      heading: "Returns and refunds",
      body: ["[Return and refund policy for food products, to be confirmed by Bo’s and counsel.]"],
    },
  ],
};
