// Supabase Edge Function: stripe-billing-pay
// Lets a hotel pay its own subscription invoice from inside the PMS - "Maha Pay" to the hotel, Stripe underneath,
// always Maha Hub's own ("billing" purpose) account in maha_stripe_keys. Nothing to set up per hotel: every
// property uses the same one platform account, the secret key never leaves this server.
//   POST { action, doc_id | doc_ids, session_id? }   (doc_ids: up to 12 invoices of one hotel, paid together in ONE charge with VAT added on top)
//     quote   -> { doc_ids } returns { net, vat, rate, total, currency } - the amounts the page shows and Stripe is charged.
//     embed   -> { doc_id } same, but the payment form is shown INSIDE the PMS page (Stripe embedded Checkout). Returns
//                { client_secret, publishable_key }. No payment-method list is sent, so Stripe offers every method switched on in
//                the Stripe Dashboard that works for the buyer's country and currency (cards, wallets, QR and bank methods).
//     methods -> { doc_ids } the payment methods Stripe can accept for these invoices right now (the ones switched on in the Stripe
//                Dashboard that work for this currency and amount), as { methods: ["card", "promptpay", ...] }. The PMS page shows them as its own tiles.
//     intent  -> { doc_ids, method: "card" | "promptpay" | another method of "methods" } the PMS's OWN payment page (no Stripe-hosted page): one PaymentIntent for the
//                quoted total. card: returns { pi, client_secret, publishable_key } and the page takes the card in Stripe Elements.
//                promptpay (Thai baht only): the PaymentIntent is confirmed here and the real QR code of its next_action comes back as
//                { pi, qr: { png, svg, expires_at } }. Either way the page then asks "confirm" with session_id = the pi_... id.
//     create  -> { doc_id } for an open 'invoice' or 'subscription' row the caller's hotel can read; returns
//                { sent:1, url } to send the browser to (a real Stripe Checkout Session, Maha Pay branded).
//     confirm -> { doc_id, session_id } after the browser returns from Checkout; verifies the session with Stripe
//                itself (never trusts the query string alone) and, only if truly paid, marks the record paid.
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, MAHA_ALLOWED_ORIGIN (optional).
// Deploy with JWT verification off (--no-verify-jwt): the function checks the signed-in person itself.
// Never log the secret key; it is read from maha_stripe_keys only inside this function, with the service role.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { markPaidAndMail } from "../_shared/paid-mail.ts";

const ALLOWED_ORIGINS = [...new Set([
  "https://maha-hub.com", "https://www.maha-hub.com", "https://solutions.maha-hub.com", "https://pms.maha-hub.com", "https://rebrand.maha-hub.com", "https://console.maha-hub.com",
  ...(Deno.env.get("MAHA_ALLOWED_ORIGIN") || "").split(",").map((x) => x.trim()).filter(Boolean),
])];
const cors = (req: Request): Record<string, string> => {
  const origin = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

const clip = (s: unknown, n: number) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);

// Stripe wants the smallest currency unit (e.g. satang, cents); most currencies are x100, a few (e.g. JPY, KRW) are not.
const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD", "UGX", "XOF", "XAF"]);
const unitAmount = (amount: number, cur: string) => ZERO_DECIMAL.has(cur.toUpperCase()) ? Math.round(amount) : Math.round(amount * 100);

// VAT rate by the hotel's country (percent). Thailand 7%; the other countries are added here later (until then 0).
const vatRate = (country: unknown): number => { const c = String(country == null ? "" : country).trim().toLowerCase(); return (c === "" || c === "thailand" || c === "th") ? 7 : 0; };

const handle = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "method_not_allowed" }, 405);

  const SB = Deno.env.get("SUPABASE_URL"), ANON = Deno.env.get("SUPABASE_ANON_KEY"), SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SB || !ANON || !SERVICE) return json(req, { error: "not_configured" }, 503);

  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return json(req, { error: "not_signed_in" }, 401);
  const userClient = createClient(SB, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u } = await userClient.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!u || !u.user) return json(req, { error: "not_signed_in" }, 401);

  let b: any; try { b = await req.json(); } catch { return json(req, { error: "bad_request" }, 400); }
  const action = clip(b.action, 10);
  if (!["create", "confirm", "embed", "quote", "intent", "methods"].includes(action)) return json(req, { error: "bad_request" }, 400);
  // one invoice (doc_id) or several (doc_ids, or doc_id with commas): all of ONE hotel (or, for a chain, all in ONE group the provider ticked together), all the same currency, all VAT invoices
  const rawIds: unknown[] = Array.isArray(b.doc_ids) ? b.doc_ids : String(b.doc_id == null ? "" : b.doc_id).split(",");
  const ids = [...new Set(rawIds.map((x) => clip(x, 60)).filter(Boolean))].slice(0, 12);
  if (!ids.length) return json(req, { error: "bad_request" }, 400);

  // the caller must be able to read this hotel's own records (RLS already enforces this on the select itself)
  const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const sel = "id,property_id,kind,no,amount,currency,status,tax_mode,group_id";
  let { data: docs } = await userClient.from("maha_billing_docs").select(sel).in("id", ids);
  if (!docs || !docs.length) return json(req, { error: "property_access_denied" }, 403);
  const rlsIds = new Set(docs.map((d: any) => d.id));
  let chainPay = false;
  if (docs.length !== ids.length) {
    const { data: all } = await admin.from("maha_billing_docs").select(sel).in("id", ids);
    if (!all || all.length !== ids.length) return json(req, { error: "property_access_denied" }, 403);
    docs = all; chainPay = true;
  }
  if (new Set(docs.map((d: any) => d.property_id)).size > 1) chainPay = true;
  if (chainPay) {
    // a chain payment: invoices of several hotels are paid together only when the provider ticked them together (one group). The caller's own
    // hotel must have an invoice in that group; an invoice of the caller's own hotel outside the group may come along, nothing else.
    const gids = [...new Set(docs.filter((d: any) => d.group_id).map((d: any) => d.group_id))];
    const loose = docs.filter((d: any) => !d.group_id);
    if (gids.length !== 1 || new Set(loose.map((d: any) => d.property_id)).size > 1 ||
        docs.some((d: any) => !rlsIds.has(d.id) && d.group_id !== gids[0]) || !docs.some((d: any) => rlsIds.has(d.id) && d.group_id === gids[0])) {
      return json(req, { error: "property_access_denied" }, 403);
    }
    const { data: props } = await admin.from("maha_properties").select("id,country").in("id", [...new Set(docs.map((d: any) => d.property_id))]);
    if (!props || new Set(props.map((p: any) => String(p.country || ""))).size !== 1) return json(req, { error: "bad_request" }, 400);   // the VAT rate follows the country
  }
  const doc = docs[0];
  const curUp = String(doc.currency || "USD").toUpperCase();
  if (docs.some((d: any) => (!chainPay && d.property_id !== doc.property_id) || String(d.currency || "USD").toUpperCase() !== curUp || !["invoice", "subscription"].includes(d.kind))) {
    return json(req, { error: "bad_request" }, 400);
  }
  if (docs.some((d: any) => d.tax_mode === "nvat")) return json(req, { error: "non_vat_invoice" }, 409);   // Non-VAT invoices are paid by bank transfer, never by card

  const { data: key } = await admin.from("maha_stripe_keys").select("secret_key,publishable_key").eq("purpose", "billing").is("property_id", null).maybeSingle();
  const secret = (key && key.secret_key || "").trim();
  if (!secret) return json(req, { error: "not_configured" }, 503);

  const { data: prop } = await admin.from("maha_properties").select("name,country").eq("id", doc.property_id).maybeSingle();
  const hotelName = clip(prop && prop.name, 120) || "Your hotel";
  const base = (Deno.env.get("MAHA_PMS_BASE") || "https://pms.maha-hub.com/").replace(/\/+$/, "") + "/";

  // VAT is added on top of the net amount of the invoices. The rate is set by the hotel's country (Thailand 7% for now; other countries 0
  // until their rates are added here). The page never decides the amount: it asks for this quote and Stripe is charged exactly this.
  const rate = vatRate(prop && prop.country);
  const netMinor = docs.reduce((t: number, d: any) => t + unitAmount(+d.amount || 0, curUp), 0);
  const vatMinor = Math.round(netMinor * rate / 100);
  const major = (m: number) => ZERO_DECIMAL.has(curUp) ? m : Math.round(m) / 100;
  if (action === "quote") {
    return json(req, { count: docs.length, currency: curUp, rate, net: major(netMinor), vat: major(vatMinor), total: major(netMinor + vatMinor), paid: docs.filter((d: any) => d.status === "paid").length });
  }
  if (docs.some((d: any) => d.status === "paid") && action !== "confirm") return json(req, { error: "already_paid" }, 409);

  const lineItems = (set: (k: string, v: unknown) => void) => {
    docs.forEach((d: any, i: number) => {
      set(`line_items[${i}][quantity]`, "1");
      set(`line_items[${i}][price_data][currency]`, curUp.toLowerCase());
      set(`line_items[${i}][price_data][unit_amount]`, String(unitAmount(+d.amount || 0, curUp)));
      set(`line_items[${i}][price_data][product_data][name]`, "Maha Pay – " + (d.kind === "subscription" ? "Subscription" : "Invoice") + " " + d.no);
      set(`line_items[${i}][price_data][product_data][description]`, hotelName);
    });
    if (vatMinor > 0) {
      const i = docs.length;
      set(`line_items[${i}][quantity]`, "1");
      set(`line_items[${i}][price_data][currency]`, curUp.toLowerCase());
      set(`line_items[${i}][price_data][unit_amount]`, String(vatMinor));
      set(`line_items[${i}][price_data][product_data][name]`, "VAT " + rate + "%");
      set(`line_items[${i}][price_data][product_data][description]`, hotelName);
    }
  };
  const idsParam = ids.join(",");
  const totalMinor = netMinor + vatMinor;

  // methods the page may offer: the card, PromptPay and the redirect / QR wallets that need nothing more than the invoice
  const OFFER = ["card", "promptpay", "alipay", "wechat_pay", "grabpay", "paynow", "fpx", "ideal", "bancontact", "eps", "p24", "klarna", "afterpay_clearpay", "kakao_pay", "naver_pay", "payco", "samsung_pay", "revolut_pay", "amazon_pay", "mobilepay", "swish", "twint", "paypal"];
  const stripeCall = (path: string, body?: URLSearchParams) => fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2024-06-20" }, body,
  });

  if (action === "methods") {
    // ask Stripe which methods it would offer for exactly this amount and currency: a throwaway PaymentIntent, cancelled at once
    const body = new URLSearchParams();
    body.append("amount", String(totalMinor)); body.append("currency", curUp.toLowerCase());
    body.append("automatic_payment_methods[enabled]", "true"); body.append("automatic_payment_methods[allow_redirects]", "always");
    const r = await stripeCall("payment_intents", body);
    const p = await r.json().catch(() => ({}));
    let list: string[] = r.ok && Array.isArray(p.payment_method_types) ? p.payment_method_types : ["card"];
    if (r.ok && p.id) { try { await stripeCall("payment_intents/" + encodeURIComponent(p.id) + "/cancel", new URLSearchParams()); } catch { /* it expires by itself */ } }
    list = list.filter((m) => OFFER.includes(m));
    if (!list.includes("card")) list.unshift("card");
    list.sort((x, y) => OFFER.indexOf(x) - OFFER.indexOf(y));
    // the publishable key and the amount let the page offer Apple Pay / Google Pay (they are card payments made through the phone's or browser's wallet)
    return json(req, { methods: list, publishable_key: (key && key.publishable_key || "").trim(), total_minor: totalMinor });
  }

  if (action === "intent") {
    const method = clip(b.method, 24);
    if (!OFFER.includes(method)) return json(req, { error: "bad_request" }, 400);
    if (method === "promptpay" && curUp !== "THB") return json(req, { error: "promptpay_thb_only" }, 400);   // PromptPay only works in Thai baht
    const pk = (key && key.publishable_key || "").trim();
    if (method === "card" && !pk) return json(req, { error: "not_configured" }, 503);
    const body = new URLSearchParams();
    const set = (k: string, v: unknown) => { if (v != null && v !== "") body.append(k, String(v)); };
    set("amount", totalMinor);
    set("currency", curUp.toLowerCase());
    set("description", "Maha Pay – " + hotelName + " – " + docs.map((d: any) => d.no).join(", ").slice(0, 200));
    set("metadata[doc_id]", doc.id);
    set("metadata[doc_ids]", idsParam);
    set("metadata[property_id]", doc.property_id);
    set("metadata[method]", method);
    const payer = clip(u.user.email, 200);
    if (payer) set("receipt_email", payer);
    set("payment_method_types[0]", method);
    if (method === "card") set("payment_method_options[card][request_three_d_secure]", "any");   // ask the bank for 3D Secure on every card payment
    const res = await stripeCall("payment_intents", body);
    const pi = await res.json().catch(() => ({}));
    if (!res.ok || !pi.id) return json(req, { error: res.status === 400 ? "method_unavailable" : "send_failed" }, res.status === 400 ? 400 : 502);
    if (method === "card") return json(req, { sent: 1, pi: pi.id, client_secret: pi.client_secret, publishable_key: pk });
    // every other method: confirm here, with the payer's e-mail; Stripe answers with the QR code or the page to send the payer to
    const cb = new URLSearchParams();
    cb.append("payment_method_data[type]", method);
    cb.append("payment_method_data[billing_details][email]", payer || "billing@maha-hub.com");
    cb.append("return_url", base + "#/sbill.invoices?maha_pay=1&doc=" + encodeURIComponent(idsParam) + "&session_id=" + encodeURIComponent(pi.id));
    if (method === "wechat_pay") { cb.append("payment_method_options[wechat_pay][client]", "web"); }
    const cr = await stripeCall("payment_intents/" + encodeURIComponent(pi.id) + "/confirm", cb);
    const ci = await cr.json().catch(() => ({}));
    if (!cr.ok || !ci.id) return json(req, { error: cr.status === 400 ? "method_unavailable" : "send_failed" }, cr.status === 400 ? 400 : 502);
    const na = ci.next_action || {};
    if (na.redirect_to_url && na.redirect_to_url.url) return json(req, { sent: 1, pi: ci.id, redirect: na.redirect_to_url.url });
    for (const k of Object.keys(na)) {
      if (!k.endsWith("_display_qr_code")) continue;
      const q = na[k] || {};
      const img = q.image_url_png || q.image_data_url || q.image_url_svg || "";
      if (img) return json(req, { sent: 1, pi: ci.id, qr: { png: img, svg: q.image_url_svg || "", expires_at: q.expires_at || 0 } });
    }
    return json(req, { error: "send_failed" }, 502);
  }

  if (action === "embed") {
    const pk = (key && key.publishable_key || "").trim();
    if (!pk) return json(req, { error: "not_configured" }, 503);
    const body = new URLSearchParams();
    const set = (k: string, v: unknown) => { if (v != null && v !== "") body.append(k, String(v)); };
    set("mode", "payment");
    set("ui_mode", "embedded");
    set("redirect_on_completion", "if_required");
    set("return_url", base + "#/sbill.invoices?maha_pay=1&doc=" + encodeURIComponent(idsParam) + "&session_id={CHECKOUT_SESSION_ID}");
    set("client_reference_id", doc.id);
    set("payment_method_options[card][request_three_d_secure]", "any");   // ask the bank for 3D Secure on every card payment
    lineItems(set);
    set("metadata[doc_id]", doc.id);
    set("metadata[doc_ids]", idsParam);
    set("metadata[property_id]", doc.property_id);
    // the payer gets Stripe's own receipt mail (Dashboard > Settings > Customer emails > Successful payments must be on)
    const payer = clip(u.user.email, 200);
    if (payer) { set("customer_email", payer); set("payment_intent_data[receipt_email]", payer); }
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2024-06-20" }, body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.client_secret) return json(req, { error: "send_failed" }, 502);
    return json(req, { sent: 1, client_secret: data.client_secret, publishable_key: pk, session_id: data.id });
  }

  if (action === "create") {
    const successUrl = base + "#/sbill.invoices?maha_pay=1&doc=" + encodeURIComponent(idsParam) + "&session_id={CHECKOUT_SESSION_ID}";
    const cancelUrl = base + "#/sbill.invoices?maha_pay=cancelled&doc=" + encodeURIComponent(idsParam);
    const body = new URLSearchParams();
    const set = (k: string, v: unknown) => { if (v != null && v !== "") body.append(k, String(v)); };
    set("mode", "payment");
    set("success_url", successUrl);
    set("cancel_url", cancelUrl);
    set("client_reference_id", doc.id);
    set("payment_method_options[card][request_three_d_secure]", "any");   // ask the bank for 3D Secure on every card payment
    set("payment_method_types[0]", "card");
    const payer2 = clip(u.user.email, 200);
    if (payer2) { set("customer_email", payer2); set("payment_intent_data[receipt_email]", payer2); }
    lineItems(set);
    set("metadata[doc_id]", doc.id);
    set("metadata[doc_ids]", idsParam);
    set("metadata[property_id]", doc.property_id);
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/x-www-form-urlencoded" }, body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return json(req, { error: "send_failed" }, 502);
    return json(req, { sent: 1, url: data.url });
  }

  // confirm
  const sessionId = clip(b.session_id, 120);
  if (!sessionId) return json(req, { error: "bad_request" }, 400);
  if (sessionId.startsWith("pi_")) {
    // a payment made on the PMS's own payment page (card or PromptPay): ask Stripe for the PaymentIntent itself
    const pr = await fetch("https://api.stripe.com/v1/payment_intents/" + encodeURIComponent(sessionId), { headers: { Authorization: "Bearer " + secret } });
    const pi = await pr.json().catch(() => ({}));
    if (!pr.ok || !pi.id) return json(req, { error: "send_failed" }, 502);
    const pIds = String((pi.metadata && (pi.metadata.doc_ids || pi.metadata.doc_id)) || "").split(",").map((x: string) => x.trim()).filter(Boolean);
    if (ids.length !== pIds.length || !ids.every((x) => pIds.includes(x)) || Number(pi.amount) !== totalMinor || String(pi.currency).toUpperCase() !== curUp) return json(req, { sent: 1, paid: false });
    if (docs.every((d: any) => d.status === "paid")) return json(req, { sent: 1, paid: true });
    const ok = pi.status === "succeeded";
    if (ok) {
      const mm = String((pi.metadata && pi.metadata.method) || "card");
      const label = mm === "promptpay" ? "Maha Pay (PromptPay)" : mm === "card" ? "Maha Pay (card)" : "Maha Pay (" + mm.replace(/_/g, " ") + ")";
      for (const d of docs) if (d.status !== "paid") await markPaidAndMail(admin, d.id, clip(pi.receipt_email || u.user.email, 200), label);
    }
    return json(req, { sent: 1, paid: ok });
  }
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(sessionId), {
    headers: { Authorization: "Bearer " + secret },
  });
  const session = await res.json().catch(() => ({}));
  if (!res.ok) return json(req, { error: "send_failed" }, 502);
  const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
  // the session must be for exactly these invoices (never trust the address alone)
  const sIds = String((session.metadata && (session.metadata.doc_ids || session.metadata.doc_id)) || session.client_reference_id || "").split(",").map((x: string) => x.trim()).filter(Boolean);
  const same = ids.length === sIds.length && ids.every((x) => sIds.includes(x));
  if (!same) return json(req, { sent: 1, paid: false });
  if (docs.every((d: any) => d.status === "paid")) return json(req, { sent: 1, paid: true });
  if (paid) {
    const payer = clip((session.customer_details && session.customer_details.email) || session.customer_email || u.user.email, 200);
    for (const d of docs) if (d.status !== "paid") await markPaidAndMail(admin, d.id, payer, "Maha Pay");
  }
  return json(req, { sent: 1, paid });
};

Deno.serve(async (req) => {
  try { return await handle(req); } catch { return json(req, { error: "server_error" }, 500); }
});
