// Supabase Edge Function: auth-email-hook
// The "Send Email" Auth Hook: Supabase calls this function for every email it would send (sign-in code, set-password / user-creation link, ...).
// It builds that system's own email (Maha PMS for hotels, Maha Provider for the provider side, Maha CRM for the company sales) and sends it through Resend.
// Secrets: SEND_EMAIL_HOOK_SECRET (the "v1,whsec_..." value Supabase shows when the hook is created), RESEND_API_KEY (a sending-only Resend key),
//          AUTH_MAIL_FROM (the sender, for example "Maha Hub <no-reply@maha-hub.com>", an address verified in Resend), SUPABASE_URL (set by Supabase).
// Deploy with JWT verification off (--no-verify-jwt): Supabase signs the call (Standard Webhooks) and this function checks the signature itself.
// Never log email addresses, codes or links.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { build } from "./render.mjs";

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

async function verified(req: Request, body: string): Promise<boolean> {
  const secret = (Deno.env.get("SEND_EMAIL_HOOK_SECRET") || "").replace(/^v1,whsec_/, "").replace(/^whsec_/, "");
  const id = req.headers.get("webhook-id") || "", ts = req.headers.get("webhook-timestamp") || "", sigs = req.headers.get("webhook-signature") || "";
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;      // a call older than 5 minutes is not accepted
  const key = await crypto.subtle.importKey("raw", b64(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mine = toB64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return sigs.split(" ").some((s) => same(s.replace(/^v1,/, ""), mine));
}

const fail = (code: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: code, message } }), { status: code, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return fail(405, "method_not_allowed");
    const body = await req.text();
    if (!(await verified(req, body))) return fail(401, "bad_signature");
    const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("AUTH_MAIL_FROM"), base = Deno.env.get("SUPABASE_URL");
    if (!key || !from || !base) return fail(503, "not_configured");
    let payload: unknown; try { payload = JSON.parse(body); } catch { return fail(400, "bad_request"); }
    // a login that shares its email address with another login signs in by a private address; the email goes to its real address
    const p = payload as { user?: { id?: string; email?: string } };
    if (/@accounts\.maha-hub\.invalid$/i.test(p.user?.email || "")) {
      const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!svc || !p.user?.id) return fail(503, "not_configured");
      const { data } = await createClient(base, svc).from("maha_login_identities").select("recovery_email").eq("user_id", p.user.id).maybeSingle();
      const real = (data as { recovery_email?: string } | null)?.recovery_email;
      if (!real) return fail(400, "no_recipient");
      p.user.email = real;
    }
    // a reset asked on the sign-in page ("Forgot password?") is a 6-digit code; the set-password link of an admin or an invitation stays a link
    let resetCode = false;
    try {
      const pp = payload as { user?: { id?: string }; email_data?: { email_action_type?: string } };
      if (pp.email_data?.email_action_type === "recovery" && pp.user?.id) {
        const svc2 = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (svc2) { const { data: cm } = await createClient(base, svc2).rpc("maha_reset_code_mode", { p_user: pp.user.id }); resetCode = cm === true; }
      }
    } catch { /* a link email is the safe fallback */ }
    // a login without a personal email: its sign-in code goes to the hotel email and says which user asked
    let managed: { username?: string; hotel?: string } | null = null;
    try {
      const pm = payload as { user?: { id?: string }; email_data?: { email_action_type?: string } };
      if (["magiclink", "email", "otp"].includes(pm.email_data?.email_action_type || "") && pm.user?.id) {
        const svc3 = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (svc3) { const { data: mi } = await createClient(base, svc3).rpc("maha_managed_info", { p_user: pm.user.id }); if ((mi as { managed?: boolean } | null)?.managed) managed = mi as { username?: string; hotel?: string }; }
      }
    } catch { /* the normal code email is the safe fallback */ }
    const m = build(payload as never, base, { resetCode, managed });
    if (!m.to) return fail(400, "no_recipient");
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text, tags: [{ name: "system", value: m.system }] }),
    });
    if (!r.ok) { console.log("resend_refused", r.status); return fail(r.status === 429 ? 429 : 502, r.status === 429 ? "over_email_send_rate_limit" : "email_failed"); }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  } catch {
    return fail(500, "server_error");
  }
});
