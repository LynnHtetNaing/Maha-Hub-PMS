// Maha Pay: mark an invoice paid and send the "Payment received" mail with the invoice, exactly once.
// Used by stripe-billing-pay (confirm) and stripe-billing-webhook, so whichever hears about the payment first does the work
// and the other finds it already paid. Sent by Brevo from the no-reply Maha Hub sender (same secrets as pms-send-mail).
// Never log the secret key, mail addresses or amounts.

const clip = (s: unknown, n: number) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const okMail = (s: string) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s);

// deno-lint-ignore no-explicit-any
export async function markPaidAndMail(admin: any, docId: string, payerEmail: string, method: string): Promise<boolean> {
  // only the call that really flips open -> paid gets a row back, so the mail goes out once
  const { data: rows } = await admin.from("maha_billing_docs").update({ status: "paid", paid_for: "Maha Pay" })
    .eq("id", docId).in("kind", ["invoice", "subscription"]).neq("status", "paid").select("id,property_id,kind,no,amount,currency,doc_date");
  const doc = rows && rows[0];
  if (!doc) return false;
  try {
    const BREVO = (Deno.env.get("BREVO_API_KEY") || "").trim().replace(/^["']|["']$/g, "");
    const to = clip(payerEmail, 200);
    if (!BREVO || !okMail(to)) return true;
    const { data: prop } = await admin.from("maha_properties").select("name,property_code").eq("id", doc.property_id).maybeSingle();
    const hotel = clip(prop && prop.name, 120) || "your hotel", code = clip(prop && prop.property_code, 20);
    const cur = String(doc.currency || "USD"), amt = cur + " " + Number(doc.amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const what = doc.kind === "subscription" ? "Subscription" : "Tax Invoice";
    const paidOn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const row = (k: string, v: string) => `<tr><td style="padding:9px 0;border-bottom:1px solid #D3E6DC;color:#52705F;width:42%">${esc(k)}</td><td style="padding:9px 0;border-bottom:1px solid #D3E6DC;color:#0D2A24;font-weight:600">${esc(v)}</td></tr>`;
    const html = `<!doctype html><html><body style="margin:0;background:#ECF6F1;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:#059669;padding:18px 28px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:12px"><img src="https://maha-hub.com/brand/maha/gate-bright.png" alt="" width="44" height="42" style="display:block;border:0"></td><td style="color:#ffffff;font-weight:bold;font-size:18px;letter-spacing:2px">MAHA HUB</td></tr></table></td></tr><tr><td style="height:3px;line-height:3px;font-size:0;background:#34D399">&nbsp;</td></tr>
<tr><td style="padding:28px"><div style="font-size:24px;line-height:1.25;font-weight:bold;color:#0D2A24;margin:0 0 6px">Payment received - thank you</div>
<p style="margin:0 0 18px;color:#5b6a73;font-size:14px">${esc(what)} <b>${esc(clip(doc.no, 40))}</b> for ${esc(hotel)} is now <b style="color:#065f46;background:#d1fae5;padding:2px 10px;border-radius:999px">PAID</b>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${row(what + " number", clip(doc.no, 40))}${row("Hotel", hotel + (code ? " (" + code + ")" : ""))}${row("Invoice date", clip(doc.doc_date, 12))}${row("Amount paid", amt)}${row("Paid on", paidOn)}${row("Paid with", method || "Maha Pay")}${row("Status", "Paid")}</table>
<p style="margin:20px 0 0;color:#5b6a73;font-size:13px">You can see this invoice any time in Maha PMS under Billing. Your bank or card provider may also send its own receipt.</p></td></tr>
<tr><td style="padding:14px 28px;background:#ECF6F1;color:#52705F;font-size:12px">This is an automatic message from Maha Hub. Please do not reply.</td></tr></table></td></tr></table></body></html>`;
    const text = `Payment received - thank you.\n${what} ${clip(doc.no, 40)} for ${hotel} is now PAID.\nAmount paid: ${amt}\nPaid on: ${paidOn}\nPaid with: ${method || "Maha Pay"}\nYou can see this invoice any time in Maha PMS under Billing.`;
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: { "api-key": BREVO, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { email: Deno.env.get("PMS_MAIL_FROM") || "noreply@maha-hub.com", name: Deno.env.get("PMS_MAIL_FROM_NAME") || "Maha Hub" }, to: [{ email: to }], subject: `Payment received - ${what} ${clip(doc.no, 40)}`, htmlContent: html, textContent: text, tags: ["maha-pay-paid"] }),
    });
  } catch { /* the invoice is paid either way; a mail problem never undoes it */ }
  return true;
}
