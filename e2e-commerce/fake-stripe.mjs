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
      return { description: price.name, quantity, amount_total: price.unit_amount * quantity };
    }
    const unit = Number(item.price_data.unit_amount);
    return { description: item.price_data.product_data.name, quantity, amount_total: unit * quantity };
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
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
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

/** A session as the API returns it, with requested expansions. */
function view(session, expand = []) {
  const rest = Object.fromEntries(Object.entries(session).filter(([key]) => !key.startsWith("_")));
  return {
    ...rest,
    ...(expand.includes("line_items") && { line_items: { object: "list", data: session._lineItems, has_more: false } }),
    ...(expand.includes("payment_intent") && { payment_intent: intents.get(session.payment_intent) }),
  };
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
        <form method="post" action="/pay/${s.id}/complete"><button>Pay</button></form>
        <a href="${escape(s.cancel_url)}">Cancel</a></main></html>`);
    }
    m = path.match(/^\/pay\/([\w]+)\/complete$/);
    if (req.method === "POST" && m && sessions.has(m[1])) {
      const s = sessions.get(m[1]);
      Object.assign(s, { status: "complete", payment_status: "paid", customer_details: { name: "E2E Shopper", email: "e2e@example.com", phone: null } });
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
