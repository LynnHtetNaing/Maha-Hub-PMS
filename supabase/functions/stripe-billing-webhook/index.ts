// Supabase Edge Function: stripe-billing-webhook
// Stripe tells us when a Maha Pay payment really succeeded (cards at once, PromptPay / QR a moment later, even if the
// payer closed the page). The signature is checked with the signing secret, then the invoice is marked paid.
// In Stripe: Developers > Webhooks > Add endpoint
//   URL    https://<project-ref>.supabase.co/functions/v1/stripe-billing-webhook
//   Events checkout.session.completed, checkout.session.async_payment_succeeded, payment_intent.succeeded
//   (payment_intent.succeeded is for the PMS's own payment page: card and PromptPay, paid even if the payer closed the page)
// Then store its signing secret (whsec_...) as the Supabase secret STRIPE_BILLING_WEBHOOK_SECRET.
// Deploy with --no-verify-jwt (Stripe has no Supabase token; the signature is the proof).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { markPaidAndMail } from "../_shared/paid-mail.ts";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

const verify = async (raw: string, header: string, secret: string) => {
  const items = header.split(",").map((p) => p.trim());
  const t = (items.find((p) => p.startsWith("t=")) || "").slice(2);
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + raw)));
  return items.some((p) => p.startsWith("v1=") && same(p.slice(3), sig));
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  const secret = Deno.env.get("STRIPE_BILLING_WEBHOOK_SECRET"), SB = Deno.env.get("SUPABASE_URL"), SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !SB || !SERVICE) return new Response("not_configured", { status: 503 });
  const raw = await req.text();
  if (!(await verify(raw, req.headers.get("Stripe-Signature") || "", secret))) return new Response("bad_signature", { status: 400 });
  let ev: any; try { ev = JSON.parse(raw); } catch { return new Response("bad_request", { status: 400 }); }
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    const s = (ev.data && ev.data.object) || {};
    // one payment can settle several invoices (metadata.doc_ids, comma separated)
    const docIds = String((s.metadata && (s.metadata.doc_ids || s.metadata.doc_id)) || s.client_reference_id || "").split(",").map((x: string) => x.trim()).filter(Boolean).slice(0, 12);
    if (docIds.length && (s.payment_status === "paid" || s.payment_status === "no_payment_required")) {
      const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
      const payer = String((s.customer_details && s.customer_details.email) || s.customer_email || "");
      for (const id of docIds) await markPaidAndMail(admin, id, payer, "Maha Pay");
    }
  }
  if (ev.type === "payment_intent.succeeded") {
    const p = (ev.data && ev.data.object) || {};
    // only the PaymentIntents made by the PMS's own payment page carry metadata.method (Checkout ones are handled above)
    const m = String((p.metadata && p.metadata.method) || "");
    const docIds = String((p.metadata && p.metadata.doc_ids) || "").split(",").map((x: string) => x.trim()).filter(Boolean).slice(0, 12);
    if (m && docIds.length && p.status === "succeeded") {
      const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
      for (const id of docIds) await markPaidAndMail(admin, id, String(p.receipt_email || ""), m === "promptpay" ? "Maha Pay (PromptPay)" : m === "card" ? "Maha Pay (card)" : "Maha Pay (" + m.replace(/_/g, " ") + ")");
    }
  }
  return new Response("ok");
});
