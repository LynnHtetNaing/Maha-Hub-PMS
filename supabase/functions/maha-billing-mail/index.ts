// Supabase Edge Function: maha-billing-mail
// Mails a hotel's Maha Hub invoice or receipt to the hotel's billing email (usually the owner of the account), from the Provider console.
//   POST { property_code, to, kind: "invoice" | "receipt", doc: { title, html }, subject? }
//   - only a platform admin (the provider) may call it;
//   - the page (doc.html) is a complete, self-contained document built by brand/maha/maha-billdoc.js; it is kept behind a secure token link
//     (the same shared-document page the CRM and the PMS use, 90 days) and the mail carries a short message and a "View" button, no attachment;
//   - a no-reply mail from the Maha Hub brand; each send is recorded in maha_pms_mail_log (who, to whom, which document, the result); at most 60 mails an hour per person.
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, BREVO_API_KEY (the same ones pms-send-mail uses).
// Optional: PMS_MAIL_FROM (default noreply@maha-hub.com), PMS_MAIL_FROM_NAME (default Maha Hub), PMS_DOC_BASE (default https://crm.maha-hub.com/d/), MAHA_ALLOWED_ORIGIN.
// One self-contained file: it can be pasted into Supabase > Edge Functions > Deploy a new function (Via Editor), with "Verify JWT" switched OFF: the function checks the signed-in person itself.
// Never log addresses, subjects, message text or keys.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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

const validEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s);
const clip = (s: unknown, n: number) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, n);
const HOURLY_LIMIT = 60;
const DOC_HTML_MAX = 3_000_000;   // the shared-document table accepts up to 6,000,000

function mailHtml(kind: string, hotelName: string, title: string, link: string): string {
  const FOREST = "#0A3020", GOLD = "#D49A38", INK = "#1f2d36", MUTED = "#5b6a73";
  const LOGO = "https://maha-hub.com/brand/maha/gate-gold.png";
  const what = kind === "receipt" ? "receipt" : "invoice";
  const line = kind === "receipt"
    ? "Thank you for your payment. Please find your receipt below."
    : "Please find your invoice below. You can view, print or save it as a PDF.";
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#eef2f0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:${INK}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef2f0"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${FOREST};padding:18px 28px"><img src="${LOGO}" alt="" height="34" style="vertical-align:middle;border:0"> <span style="color:#fff;font-size:18px;letter-spacing:2px;vertical-align:middle;margin-left:8px">MAHA HUB</span></td></tr>
<tr><td style="padding:26px 28px">
<p style="margin:0 0 14px">Dear ${esc(hotelName)},</p>
<p style="margin:0 0 18px">${esc(line)}</p>
<p style="margin:0 0 22px;color:${MUTED};font-size:13.5px">${esc(title)}</p>
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:${GOLD};color:#1a1a1a;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:8px">View ${what}</a></p>
<p style="margin:0;color:${MUTED};font-size:12.5px">Maha Hub Group of Companies Limited<br>This is an automatic message, please do not reply.</p>
</td></tr></table></td></tr></table></body></html>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "method_not_allowed" }, 405);

  const SB = Deno.env.get("SUPABASE_URL"), ANON = Deno.env.get("SUPABASE_ANON_KEY"), SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const BREVO = (Deno.env.get("BREVO_API_KEY") || "").trim().replace(/^["']|["']$/g, "");
  if (!SB || !ANON || !SERVICE || !BREVO) return json(req, { error: "not_configured" }, 503);

  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return json(req, { error: "not_signed_in" }, 401);
  const userClient = createClient(SB, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u } = await userClient.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (!u || !u.user) return json(req, { error: "not_signed_in" }, 401);
  const { data: isAdmin } = await userClient.rpc("maha_is_platform_admin");
  if (isAdmin !== true) return json(req, { error: "forbidden" }, 403);

  let b: any; try { b = await req.json(); } catch { return json(req, { error: "bad_request" }, 400); }
  const code = clip(b.property_code, 40).trim(), to = clip(b.to, 254).trim().toLowerCase();
  const kind = b.kind === "receipt" ? "receipt" : b.kind === "invoice" ? "invoice" : "";
  if (!code || !validEmail(to) || !kind || !b.doc || typeof b.doc !== "object") return json(req, { error: "bad_request" }, 400);
  const title = clip(b.doc.title, 160).trim() || (kind === "receipt" ? "Receipt" : "Invoice");
  const docHtml = String(b.doc.html || "");
  if (!docHtml.trim()) return json(req, { error: "bad_request" }, 400);
  if (docHtml.length > DOC_HTML_MAX) return json(req, { error: "doc_too_large" }, 413);

  const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: prop } = await admin.from("maha_properties").select("id,name").eq("property_code", code).maybeSingle();
  if (!prop) return json(req, { error: "property_not_found" }, 404);

  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await admin.from("maha_pms_mail_log").select("id", { count: "exact", head: true }).eq("sent_by", u.user.id).gte("created_at", since);
  if ((count || 0) >= HOURLY_LIMIT) return json(req, { error: "too_many" }, 429);

  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const { error: insErr } = await admin.from("maha_shared_docs").insert({ token, title, html: docHtml, created_by: u.user.id });
  if (insErr) return json(req, { error: "send_failed" }, 502);
  const link = (Deno.env.get("PMS_DOC_BASE") || "https://crm.maha-hub.com/d/") + token;
  const hotelName = clip(prop.name, 120) || "Hotel";
  const subject = clip(b.subject, 200).trim() || (title + " - Maha Hub");
  const FROM = { name: Deno.env.get("PMS_MAIL_FROM_NAME") || "Maha Hub", email: Deno.env.get("PMS_MAIL_FROM") || "noreply@maha-hub.com" };
  const text = `Dear ${hotelName},\n\n${kind === "receipt" ? "Thank you for your payment. Please find your receipt using the link below." : "Please find your invoice using the link below. You can view, print or save it as a PDF."}\n\n${title}: ${link}\n\nMaha Hub Group of Companies Limited\nThis is an automatic message, please do not reply.`;
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": BREVO, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: FROM, to: [{ email: to }], subject, htmlContent: mailHtml(kind, hotelName, title, link), textContent: text, tags: ["billing-" + kind] }),
  });
  const out = await res.json().catch(() => ({}));
  await admin.from("maha_pms_mail_log").insert({
    property_id: prop.id, sent_by: u.user.id, sent_by_name: clip(u.user.email, 80), to_email: to, subject, doc: "billing-" + kind, rsvn: clip(title, 40),
    status: res.ok ? "sent" : "failed", error: res.ok ? "" : clip(out?.message || res.status, 120),
  });
  if (!res.ok) return json(req, { error: "send_failed" }, 502);
  return json(req, { sent: 1 });
});
