// A tiny stand-in for the Stripe API, for the automated commerce tests only
// (npm run test:e2e:commerce). It implements just the calls the site makes,
// plus a fake hosted payment page that "pays", sends a signed webhook to the
// site and returns to the site, like Stripe Checkout. No real Stripe account
// or network access is involved.
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_STRIPE_PORT ?? 12111);
const BASE = `http://localhost:${PORT}`;
const WEBHOOK_URL = process.env.FAKE_STRIPE_WEBHOOK_URL;
const WEBHOOK_SECRET = process.env.FAKE_STRIPE_WEBHOOK_SECRET;

/** Stripe Prices by lookup key (must match the e2e content fixture). */
const prices = { "BOS-ORIGINAL-4OZ": { id: "price_e2e_original", unit_amount: 1234, name: "The Original" } };

/**
 * Promotion codes accepted on the fake payment page. E2E10 is restricted to
 * products (like a coupon with "applies to" set in Stripe), so it never
 * discounts the delivery fee; E2EFREE makes the whole order free.
 */
const promotionCodes = {
  E2E10: { id: "promo_e2e10", object: "promotion_code", code: "E2E10", percentOff: 10, productsOnly: true },
  E2EFREE: { id: "promo_e2efree", object: "promotion_code", code: "E2EFREE", percentOff: 100, productsOnly: false },
};

const sessions = new Map();
const intents = new Map();
const webhooks = [];

const id = (prefix) => `${prefix}${randomBytes(12).toString("hex")}`;

/** Parses Stripe's form encoding (a[b][0][c]=d) into nested objects and arrays. */
function parseForm(text) {
  const out = {};
  for (const [rawKey, value] of new URLSearchParams(text)) {
    const keys = rawKey.replace(/\]/g, "").split("[");
    let node = out;
    keys.forEach((key, i) => {
      const last = i === keys.length - 1;
      const nextIsIndex = !last && /^\d+$/.test(keys[i + 1]);
      if (last) node[key] = value;
      else node = node[key] ??= nextIsIndex ? [] : {};
    });
  }
  return out;
}

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const notFound = (res, message) => json(res, 404, { error: { type: "invalid_request_error", message } });
const body = (req) => new Promise((resolve) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => resolve(b)); });
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function createSession(params) {
  const lineItems = (params.line_items ?? []).map((item) => {
    const quantity = Number(item.quantity ?? 1);
    if (item.price) {
      const price = Object.values(prices).find((p) => p.id === item.price);
      if (!price) throw new Error(`No such price: ${item.price}`);
      const amount = price.unit_amount * quantity;
      return { description: price.name, quantity, amount_subtotal: amount, amount_total: amount, _product: true };
    }
    const amount = Number(item.price_data.unit_amount) * quantity;
    return { description: item.price_data.product_data.name, quantity, amount_subtotal: amount, amount_total: amount, _product: false };
  });
  const total = lineItems.reduce((sum, l) => sum + l.amount_total, 0);
  const intent = { id: id("pi_e2e"), object: "payment_intent", metadata: {}, shipping: params.payment_intent_data?.shipping ?? null };
  intents.set(intent.id, intent);
  const session = {
    id: id("cs_test_"),
    object: "checkout.session",
    livemode: false,
    status: "open",
    payment_status: "unpaid",
    url: "",
    created: Math.floor(Date.now() / 1000),
    amount_subtotal: total,
    amount_total: total,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0, _discounts: [] },
    metadata: params.metadata ?? {},
    customer_details: null,
    payment_intent: intent.id,
    success_url: params.success_url,
    cancel_url: params.cancel_url,
    _params: params,
    _lineItems: lineItems,
  };
  session.url = `${BASE}/pay/${session.id}`;
  sessions.set(session.id, session);
  return session;
}

/** Drops the fake's own bookkeeping (keys starting with "_"). */
const strip = (obj) => Object.fromEntries(Object.entries(obj).filter(([key]) => !key.startsWith("_")));

/** A session as the API returns it, with requested expansions. */
function view(session, expand = []) {
  const totals = session.total_details;
  return {
    ...strip(session),
    total_details: {
      ...strip(totals),
      ...(expand.includes("total_details.breakdown") && {
        breakdown: {
          discounts: totals._discounts.map((d) => ({ amount: d.amount, discount: { object: "discount", promotion_code: d.promo } })),
          taxes: [],
        },
      }),
    },
    ...(expand.includes("line_items") && { line_items: { object: "list", data: session._lineItems.map(strip), has_more: false } }),
    ...(expand.includes("payment_intent") && { payment_intent: intents.get(session.payment_intent) ?? null }),
  };
}

/** Applies a promotion code the way Stripe does: line totals and the session total drop. */
function applyPromotionCode(session, entered) {
  const promo = promotionCodes[entered.trim().toUpperCase()];
  if (!promo) throw new Error(`Unknown promotion code: ${entered}`);
  let discount = 0;
  for (const line of session._lineItems) {
    if (promo.productsOnly && !line._product) continue;
    const off = Math.round((line.amount_subtotal * promo.percentOff) / 100);
    line.amount_total = line.amount_subtotal - off;
    discount += off;
  }
  session.amount_total = session.amount_subtotal - discount;
  session.total_details.amount_discount = discount;
  session.total_details._discounts = [{ amount: discount, promo: promo.id }];
}

async function sendWebhook(session) {
  const payload = JSON.stringify({
    id: id("evt_e2e"),
    object: "event",
    type: "checkout.session.completed",
    data: { object: view(session) },
  });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
  const res = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` },
    body: payload,
  });
  webhooks.push({ session: session.id, status: res.status });
  return res.status;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const path = url.pathname;
  const query = parseForm(url.search.slice(1));
  try {
    if (path === "/health") return json(res, 200, { ok: true });

    // --- The Stripe API ----------------------------------------------------
    if (req.method === "GET" && path === "/v1/prices") {
      const keys = query.lookup_keys ?? [];
      const data = keys.filter((k) => prices[k]).map((k) => ({
        id: prices[k].id, object: "price", lookup_key: k, unit_amount: prices[k].unit_amount, currency: "usd", type: "one_time", active: true,
      }));
      return json(res, 200, { object: "list", data, has_more: false });
    }
    if (req.method === "GET" && path === "/v1/checkout/sessions") {
      const data = [...sessions.values()].filter((s) => !query.status || s.status === query.status).map((s) => view(s));
      return json(res, 200, { object: "list", data, has_more: false });
    }
    if (req.method === "POST" && path === "/v1/checkout/sessions") {
      return json(res, 200, view(createSession(parseForm(await body(req)))));
    }
    let m = path.match(/^\/v1\/checkout\/sessions\/([\w]+)$/);
    if (req.method === "GET" && m) {
      const session = sessions.get(m[1]);
      return session ? json(res, 200, view(session, query.expand ?? [])) : notFound(res, `No such checkout.session: '${m[1]}'`);
    }
    m = path.match(/^\/v1\/promotion_codes\/([\w]+)$/);
    if (req.method === "GET" && m) {
      const promo = Object.values(promotionCodes).find((p) => p.id === m[1]);
      return promo ? json(res, 200, { id: promo.id, object: promo.object, code: promo.code, active: true }) : notFound(res, `No such promotion_code: '${m[1]}'`);
    }
    m = path.match(/^\/v1\/payment_intents\/([\w]+)$/);
    if (req.method === "POST" && m) {
      const intent = intents.get(m[1]);
      if (!intent) return notFound(res, `No such payment_intent: '${m[1]}'`);
      intent.metadata = { ...intent.metadata, ...(parseForm(await body(req)).metadata ?? {}) };
      return json(res, 200, intent);
    }

    // --- The fake hosted payment page ---------------------------------------
    m = path.match(/^\/pay\/([\w]+)$/);
    if (req.method === "GET" && m && sessions.has(m[1])) {
      const s = sessions.get(m[1]);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(`<!doctype html><html lang="en"><title>Fake Stripe Checkout</title><main>
        <h1>Fake Stripe Checkout (automated tests)</h1>
        <ul>${s._lineItems.map((l) => `<li>${l.quantity} × ${escape(l.description)}</li>`).join("")}</ul>
        <p id="submit-message">${escape(s._params.custom_text?.submit?.message ?? "")}</p>
        <form method="post" action="/pay/${s.id}/complete">
          ${s._params.allow_promotion_codes === "true" ? '<label>Promotion code <input name="promotion_code"></label>' : ""}
          <button>Pay</button>
        </form>
        <a href="${escape(s.cancel_url)}">Cancel</a></main></html>`);
    }
    m = path.match(/^\/pay\/([\w]+)\/complete$/);
    if (req.method === "POST" && m && sessions.has(m[1])) {
      const s = sessions.get(m[1]);
      const entered = new URLSearchParams(await body(req)).get("promotion_code");
      if (entered) {
        if (s._params.allow_promotion_codes !== "true") throw new Error("This session doesn't accept promotion codes");
        applyPromotionCode(s, entered);
      }
      const free = s.amount_total === 0;
      if (free) {
        // Like Stripe: a free order has no payment, so no PaymentIntent.
        intents.delete(s.payment_intent);
        s.payment_intent = null;
      }
      Object.assign(s, {
        status: "complete",
        payment_status: free ? "no_payment_required" : "paid",
        customer_details: { name: "E2E Shopper", email: "e2e@example.com", phone: null },
      });
      await sendWebhook(s);
      res.writeHead(303, { location: s.success_url.replace("{CHECKOUT_SESSION_ID}", s.id) });
      return res.end();
    }

    // --- Test controls ---------------------------------------------------------
    if (path === "/_test/state") {
      return json(res, 200, {
        sessions: [...sessions.values()].map((s) => ({ ...view(s, ["payment_intent"]), params: s._params })),
        webhooks,
      });
    }
    m = path.match(/^\/_test\/resend\/([\w]+)$/);
    if (req.method === "POST" && m && sessions.has(m[1])) return json(res, 200, { status: await sendWebhook(sessions.get(m[1])) });

    return notFound(res, `Fake Stripe doesn't handle ${req.method} ${path}`);
  } catch (error) {
    return json(res, 400, { error: { type: "invalid_request_error", message: error.message } });
  }
});

server.listen(PORT, () => console.log(`Fake Stripe listening on ${BASE}`));
