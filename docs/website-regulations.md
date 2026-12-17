# Bo’s — Website Regulatory Requirements

## 1. Purpose

Bo’s will initially operate under the Texas Cottage Food Law, as amended by Senate Bill 541.

The website must support e-commerce while complying with the restrictions applicable to Texas cottage food production operations.

The architecture should accommodate future commercial expansion without requiring a complete redesign of the e-commerce platform.

## 2. Business Operating Restrictions

- Annual gross cottage food sales may not exceed the statutory $150,000 baseline, as adjusted annually for inflation. The applicable amount must be confirmed for each operating year.
- Products must qualify for sale under Texas Cottage Food Law.
- Initial products are intended to be non-TCS (non-time/temperature-controlled for safety) nut butters, subject to product safety validation.
- Products must be properly packaged and labeled.
- The business owner must hold an accredited food handler certification.
- DSHS registration is planned to protect the owner's residential address.

## 3. Permitted Website Features

The website may support:

- Individual product purchases.
- Multiple-unit purchases.
- Variety packs.
- Recurring subscriptions.
- Local personal delivery.
- In-person order fulfillment.
- Farmers market pickup, subject to applicable fulfillment requirements.
- Online payment processing.
- Customer accounts.
- Order history.
- Promotional discounts.
- Private customer feedback.
- Product reviews.
- Recipe content.
- Email marketing.
- Customer loyalty programs.

## 4. Shipping and Fulfillment Restrictions

### 4.1 Prohibited Fulfillment Methods

While operating under the Texas Cottage Food Law, products purchased online must not be shipped or mailed to consumers through conventional shipping services.

Disable:

- USPS shipping.
- UPS shipping.
- FedEx shipping.
- Conventional third-party courier fulfillment.
- Interstate shipping.
- Nationwide shipping.
- International shipping.
- Automated shipping label generation.
- Shipping rate calculators.
- Free-shipping promotions.

### 4.2 Permitted Fulfillment Methods

Products purchased online must be personally delivered to the consumer by:

- The cottage food operator.
- An employee of the operator.
- A household member of the operator.

The website should initially support:

- Local personal delivery.
- Scheduled in-person pickup.
- Farmers market order collection.

Pickup arrangements must satisfy applicable personal delivery requirements.

### 4.3 Delivery Area Configuration

The administrator must be able to:

- Configure eligible ZIP codes.
- Configure a local delivery radius.
- Establish delivery fees.
- Establish minimum order amounts.
- Configure available delivery days.
- Configure pickup places and dates (admin area).
- Configure delivery days and the order deadline (admin area).
- Temporarily disable fulfillment methods.
- Restrict checkout for unsupported locations.

Delivery restrictions must be enforced server-side, not solely through the user interface.

### 4.4 Customer Notification

Display the following or equivalent language:

> Bo’s currently operates under the Texas Cottage Food Law. Our products are available through local personal delivery and designated in-person pickup locations. Conventional shipping is not currently available.

Display this information on:

- Product pages.
- Shopping cart.
- Checkout.
- Delivery information page.
- Frequently asked questions.

## 5. Mandatory Product Information

### 5.1 Information Before Payment

Customers must receive applicable product labeling information before payment is accepted, excluding the operator's residential address.

Every purchasable product must have an accessible product information section containing:

- Common or usual product name.
- Business name.
- Ingredient list.
- Major food allergen declarations.
- Required cottage food disclosure.
- Applicable safe handling instructions.
- Net weight.
- Applicable storage instructions.

Ingredient lists, net weight and storage instructions are included as proposed product information standards. Their precise regulatory requirements must be verified before launch.

### 5.2 Required Cottage Food Disclosure

The following statement must be displayed legibly:

**THIS PRODUCT WAS PRODUCED IN A PRIVATE RESIDENCE THAT IS NOT SUBJECT TO GOVERNMENTAL LICENSING OR INSPECTION.**

The statement must not be paraphrased, abbreviated or replaced with a generic homemade-food disclaimer.

Display it on each product page and make it accessible during checkout before payment.

### 5.3 Residential Address Privacy

Before payment:

- Do not display the owner's residential address as part of the required online labeling information.

After payment:

- Provide the required operator address unless the operation has registered with DSHS and qualifies for the address exemption.
- Use the applicable DSHS registration identification once registration is completed and its requirements are verified.

Do not hardcode the residential address into publicly accessible application components.

## 6. Allergen Management

Each product must maintain its own allergen declaration.

Potential allergens include:

- Almonds.
- Cashews.
- Macadamia nuts.
- Pecans.
- Hazelnuts.
- Peanuts.
- Milk.
- Soy.
- Wheat.
- Sesame.
- Eggs.
- Other applicable major food allergens.

The system must support additional allergens as new formulations are introduced.

### Requirements

- Display applicable allergens prominently on product pages.
- Make allergen information available before checkout.
- Maintain allergen information independently for each flavor.
- Support cross-contact advisories where appropriate.
- Do not make unsupported allergen-free claims.
- Prevent publication of products with incomplete allergen information.
- Preserve historical allergen information associated with completed orders.

## 7. Subscription Restrictions

Subscriptions must comply with the same requirements as individual online purchases.

### Supported functionality

- Recurring local personal delivery.
- Recurring designated pickup.
- Configurable delivery frequency.
- Flavor selection.
- Variety subscriptions.
- Subscription discounts.
- Pause subscription.
- Skip upcoming order.
- Modify subscription.
- Cancel subscription.

### Restrictions

- Subscriptions must not bypass delivery-area validation.
- Subscriptions must not enable conventional shipping.
- Customers must receive applicable product labeling information before payment.
- Material ingredient or allergen changes should trigger customer notification and review before subsequent fulfillment.
- Subscription renewals must remain subject to applicable cottage food restrictions.

## 8. Marketing and Health Claims

Advertising and marketing claims must comply with applicable federal regulations.

Do not publish unsubstantiated claims that products:

- Treat diabetes.
- Reverse insulin resistance.
- Lower cholesterol.
- Cure diseases.
- Prevent diseases.
- Cause weight loss.
- Provide guaranteed medical benefits.

### Preferred marketing approach

Use factual, verifiable descriptions, such as:

- Made with roasted almonds.
- Made with cashews and macadamia nuts.
- Made with unsweetened coconut.
- Made with five ingredients, where accurate.
- Small-batch production.
- Short on Ingredients. Long on Flavor.

Claims such as the following require appropriate verification before publication:

- Sugar-free.
- No added sugar.
- Low carbohydrate.
- Keto-friendly.
- High protein.
- Gluten-free.
- Organic.
- Heart healthy.
- All natural.

Do not generate nutritional or health claims automatically from product names or marketing descriptions.

## 9. Product Administration

Each product record should support:

- Product ID.
- SKU.
- Product name.
- Flavor.
- Description.
- Ingredients.
- Allergens.
- Cross-contact advisory.
- Net weight.
- Storage instructions.
- Cottage food disclosure.
- Nutritional information, when available.
- Retail price.
- Inventory quantity.
- Product photographs.
- Recipe version.
- TCS classification.
- Regulatory approval status.
- Label approval status.
- Subscription eligibility.
- Product availability.
- Publication status.

Products must not be available for purchase until required product information and applicable safety reviews are complete.

## 10. Revenue Monitoring

Sales monitoring should use the applicable annual gross cottage food sales limit: the statutory $150,000 baseline as adjusted annually for inflation.

Track:

- Website sales.
- Farmers market sales.
- Subscription sales.
- Wholesale sales.
- Other direct sales.

Provide a mechanism for importing or manually recording sales conducted outside the website.

### Proposed internal warning thresholds

| Annual gross sales | Action |
|---|---|
| $75,000 | Informational notification |
| $100,000 | Begin commercial expansion planning |
| $125,000 | Escalated compliance warning |
| $140,000 | Immediate management review |
| Applicable annual limit | Prevent transactions that would exceed the inflation-adjusted limit |

These warning thresholds are internal business controls, not statutory thresholds. Review them whenever the inflation-adjusted annual limit changes.

## 11. Future Wholesale Support

Texas Cottage Food Law permits qualifying non-TCS products to be sold through registered cottage food vendors under applicable contractual arrangements.

Future website functionality may include:

- Wholesale customer accounts.
- Wholesale pricing.
- Minimum order quantities.
- Vendor registration verification.
- Vendor agreement management.
- Wholesale inventory allocation.
- Vendor order history.
- Invoice generation.

Wholesale purchasing must remain disabled until the applicable vendor registration, contractual, signage and fulfillment requirements have been verified.

## 12. QR Code Integration

Product labels will include a QR code directing customers to the Bo’s website.

QR code destinations should:

- Use permanent URLs controlled by the business.
- Support mobile devices.
- Provide product information.
- Provide ingredient and allergen information.
- Provide recipe suggestions.
- Support reordering.
- Support subscription enrollment.
- Provide private customer feedback.
- Provide customer support information.

QR codes must supplement, not replace, mandatory physical product labeling.

## 13. Customer Feedback and Refunds

The website should support private customer feedback, including:

- Product purchased.
- Flavor.
- Batch number.
- Customer satisfaction rating.
- Flavor suggestions.
- Product quality concerns.
- Packaging concerns.
- Optional customer contact information.

Publish a clear return and refund policy addressing:

- Damaged products.
- Incorrect orders.
- Product quality concerns.
- Refund requests.
- Replacement products.
- Subscription cancellations.

Potential food safety complaints should be flagged for immediate administrative review.

## 14. Batch Traceability

The administration system should support tracking:

- Production batch number.
- Production date.
- Recipe version.
- Ingredient supplier lot numbers.
- Quantity produced.
- Quantity sold.
- Remaining inventory.
- Applicable best-by date.
- Orders associated with each batch.

This is a recommended internal food safety and quality control capability, not a claim that the packet mandates batch tracking for ordinary nut butters.

The system should support identifying affected customers and inventory in the event of a product recall.

## 15. Regulatory Operating Modes

Design the application with configurable regulatory operating modes.

### Mode 1 — Texas Cottage Food

Initial production mode.

- Conventional shipping disabled.
- Local fulfillment only.
- Cottage food disclosures enabled.
- Annual revenue monitoring enabled.
- Applicable product eligibility restrictions enabled.
- Wholesale restricted to qualifying cottage food vendor arrangements.

### Mode 2 — Commercial Food Production

Future expansion mode.

Potential capabilities:

- Nationwide shipping.
- Interstate commerce.
- Conventional wholesale distribution.
- Commercial fulfillment partners.
- Expanded retail partnerships.
- Commercial manufacturing.

Commercial mode must not be activated until the necessary licensing, manufacturing, labeling and regulatory requirements have been satisfied.

## 16. Launch Acceptance Criteria

Before enabling live checkout:

- [ ] Every product has complete labeling information.
- [ ] Every product has verified allergen declarations.
- [ ] Required cottage food disclosure is visible before payment.
- [ ] Residential address handling is compliant.
- [ ] Unsupported delivery locations are rejected.
- [ ] Conventional shipping is disabled.
- [ ] Subscription fulfillment follows local delivery restrictions.
- [ ] Product marketing claims have been reviewed.
- [ ] Annual gross sales monitoring is operational.
- [ ] Refund policy is published.
- [ ] Private customer feedback is operational.
- [ ] QR code destinations are functional.
- [ ] Product safety and storage requirements have been established.
- [ ] Regulatory requirements have been reviewed before production deployment.

## 17. Regulatory References

Primary reference materials:

1. Texas A&M AgriLife Extension — Selling Foods Made at Home: Texas Cottage Food Law.
2. City of Fulshear — Health: Food Safety Requirements for Temporary Events.
3. Texas Senate Bill 541.
4. Texas Department of State Health Services — Texas Cottage Food Production.

Official resources:

- https://www.dshs.texas.gov/retail-food-establishments/texas-cottage-food-production
- https://foodsafety.tamu.edu/
- https://agrilifelearn.tamu.edu/

## 18. Implementation Principles

- Regulatory compliance takes precedence over sales convenience.
- Enforce restrictions at the server level.
- Do not rely exclusively on frontend validation.
- Default to restrictive behavior when compliance information is missing.
- Maintain configurable regulatory settings.
- Do not automatically enable new sales channels.
- Preserve existing approved Bo’s branding.
- Avoid architectural decisions that prevent future commercial expansion.

The initial website must operate as a compliant Texas cottage food e-commerce platform while providing a foundation for eventual commercial growth.
