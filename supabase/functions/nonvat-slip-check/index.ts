// Supabase Edge Function: nonvat-slip-check
// A Non-VAT hotel attached a transfer slip to its "I have paid" claim. This reads the slip and compares four things with what is
// expected: the AMOUNT (the invoices' total), the DATE (today, or at most 1 day before the claim), the RECEIVER (bank + name or visible
// account digits, against the details the admin saved in Console > Non-VAT Setting) and that the same file was NOT USED BEFORE.
// All four right -> auto_ok = true (the hotel is not asked again; the admin still confirms). Anything else, or no reader -> auto_ok stays
// false and the claim simply waits for the admin. This function NEVER rejects a hotel and NEVER marks an invoice paid.
// Reading a picture does not prove the money arrived: the admin's Confirm is the real approval.
//   POST { slip_id }  -> { checked: true, auto_ok, checks: { amount, date, receiver, unused } }
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY (without it every claim just waits for the admin),
//          MAHA_ALLOWED_ORIGIN (optional). Deploy with --no-verify-jwt: the function checks the signed-in person itself.
// Never log the key, the slip contents, names, account numbers or amounts.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

const MODEL = "claude-haiku-5-5";
const clip = (s: unknown, n: number) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const lower = (s: unknown) => clip(s, 300).toLowerCase();
const digits = (s: unknown) => clip(s, 80).replace(/\D+/g, "");

// the common Thai banks, by every spelling a slip may use
const BANKS: string[][] = [
  ["kbank", "kasikorn", "kasikornbank", "กสิกร"],
  ["scb", "siam commercial", "ไทยพาณิชย์"],
  ["bbl", "bangkok bank", "กรุงเทพ"],
  ["ktb", "krungthai", "krung thai", "กรุงไทย"],
  ["bay", "krungsri", "ayudhya", "กรุงศรี"],
  ["ttb", "tmb", "thanachart", "ทหารไทย", "ธนชาต"],
  ["gsb", "government savings", "ออมสิน"],
  ["baac", "ธ.ก.ส", "เพื่อการเกษตร"],
  ["uob", "ยูโอบี"],
  ["cimb", "ซีไอเอ็มบี"],
  ["lh bank", "lhbank", "land and houses", "แลนด์ แอนด์ เฮ้าส์"],
  ["kkp", "kiatnakin", "เกียรตินาคิน"],
  ["tisco", "ทิสโก้"],
  ["icbc", "ไอซีบีซี"],
  ["promptpay", "พร้อมเพย์"],
];
const bankGroup = (s: string): number => { const t = lower(s); if (!t) return -1; return BANKS.findIndex((g) => g.some((a) => t.includes(a))); };

const NOISE = new Set(["co", "ltd", "limited", "company", "the", "mr", "mrs", "ms", "miss", "นาย", "นาง", "นางสาว", "บริษัท", "จำกัด", "บจก", "หจก"]);
const nameTokens = (s: unknown) => lower(s).split(/[^a-z0-9฀-๿]+/).filter((x) => x.length >= 3 && !NOISE.has(x));

// a slip hides part of the receiver's account number (xxx-x-x1234-x): every visible run of 3+ digits must sit inside the real number
const accountSeen = (read: unknown, ...real: unknown[]) => {
  const runs = clip(read, 60).split(/[^0-9]+/).filter((r) => r.length >= 3);
  if (!runs.length) return false;
  const nums = real.map(digits).filter(Boolean);
  return nums.some((n) => runs.every((r) => n.includes(r)));
};

const bangkokDay = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
const addDay = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (u: Uint8Array) => { let s = ""; const CH = 0x8000; for (let i = 0; i < u.length; i += CH) s += String.fromCharCode(...u.subarray(i, i + CH)); return btoa(s); };

const PROMPT = `This is a bank transfer slip (Thai or other bank). Read it and answer with ONE JSON object only, no other text:
{"is_slip": true|false, "amount": number|null, "currency": "THB"|null, "date": "YYYY-MM-DD"|null, "receiver_bank": string|null, "receiver_name": string|null, "receiver_account": string|null}
Rules: "date" is the transfer date in the Gregorian calendar (if the year is a Buddhist year such as 2569, subtract 543). "amount" is the transferred amount as a plain number. "receiver_*" describe the person or company that RECEIVED the money (the "to" side), exactly as printed, keeping masked digits such as x. If it is not a transfer slip, set is_slip false and the rest null.`;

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
  let b: any; try { b = await req.json(); } catch { return json(req, { error: "bad_request" }, 400 ); }
  const slipId = clip(b && b.slip_id, 60);
  if (!/^[0-9a-f-]{36}$/i.test(slipId)) return json(req, { error: "bad_request" }, 400);

  // the person must be able to read this claim (RLS: their own hotel, or a platform admin)
  const { data: seen } = await userClient.from("maha_billing_slips").select("id").eq("id", slipId).maybeSingle();
  if (!seen) return json(req, { error: "not_found" }, 404);
  const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: slip } = await admin.from("maha_billing_slips").select("*").eq("id", slipId).maybeSingle();
  if (!slip) return json(req, { error: "not_found" }, 404);
  if (slip.check_result) return json(req, { checked: true, auto_ok: !!slip.auto_ok });   // one check per claim
  if (slip.status !== "waiting" || !slip.path) return json(req, { checked: false });

  const save = async (result: Record<string, unknown>, ok: boolean, hash: string | null) => {
    await admin.from("maha_billing_slips").update({ check_result: result, auto_ok: ok, file_hash: hash }).eq("id", slipId).eq("status", "waiting");
    return json(req, { checked: true, auto_ok: ok, checks: (result as any).checks || null });
  };

  // the file
  const dl = await admin.storage.from("billing-slips").download(slip.path);
  if (dl.error || !dl.data) return json(req, { error: "file_unreadable" }, 422);
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  const hash = hex(await crypto.subtle.digest("SHA-256", bytes));
  const { data: same } = await admin.from("maha_billing_slips").select("id").eq("file_hash", hash).neq("id", slipId).in("status", ["waiting", "paid"]).limit(1);
  const unused = !(same && same.length);

  // what is expected
  const { data: ps } = await admin.from("maha_platform_settings").select("data").eq("key", "nonvat").maybeSingle();
  const nv = (ps && ps.data) || {};
  const { data: docs } = await admin.from("maha_billing_docs").select("amount").in("id", slip.doc_ids || []);
  const expected = (docs || []).reduce((t: number, d: any) => t + Number(d.amount || 0), 0);

  const KEY = (Deno.env.get("ANTHROPIC_API_KEY") || "").trim().replace(/^["']|["']$/g, "");
  if (!KEY) return await save({ ok: false, reason: "reader_not_set_up", checks: { amount: null, date: null, receiver: null, unused }, at: new Date().toISOString() }, false, hash);

  // read the slip
  let read: any = null;
  try {
    const isPdf = slip.mime === "application/pdf";
    const part = isPdf
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(bytes) } }
      : { type: "image", source: { type: "base64", media_type: slip.mime, data: b64(bytes) } };
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 400, messages: [{ role: "user", content: [part, { type: "text", text: PROMPT }] }] }),
    });
    if (r.ok) {
      const j = await r.json();
      const text = (j.content || []).map((c: any) => c.text || "").join("");
      const m = text.match(/\{[\s\S]*\}/);
      if (m) read = JSON.parse(m[0]);
    }
  } catch { read = null; }
  if (!read || read.is_slip !== true) return await save({ ok: false, reason: read ? "not_a_slip" : "unreadable", checks: { amount: null, date: null, receiver: null, unused }, at: new Date().toISOString() }, false, hash);

  // compare
  const amount = Number(read.amount);
  const amountOk = Number.isFinite(amount) && expected > 0 && Math.abs(amount - expected) < 0.005;
  const claimDay = bangkokDay(Date.parse(slip.created_at) || Date.now());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(read.date || "")) ? String(read.date) : "";
  const dateOk = !!day && (day === claimDay || day === addDay(claimDay, -1));
  const gBank = bankGroup(String(nv.bank || "")), gSlip = bankGroup(String(read.receiver_bank || ""));
  const bankOk = gBank >= 0 ? gBank === gSlip : (lower(nv.bank).length > 2 && lower(read.receiver_bank).includes(lower(nv.bank)));
  const want = nameTokens(nv.accName), got = lower(read.receiver_name);
  const nameOk = want.length > 0 && want.some((w) => got.includes(w));
  const accOk = accountSeen(read.receiver_account, nv.accNo, nv.promptpay);
  const receiverOk = (bankOk && (nameOk || accOk)) || (nameOk && accOk);
  const ok = amountOk && dateOk && receiverOk && unused;
  return await save({
    ok, checks: { amount: amountOk, date: dateOk, receiver: receiverOk, unused },
    read: { amount: Number.isFinite(amount) ? amount : null, date: day || null, bank: clip(read.receiver_bank, 60) || null, name: clip(read.receiver_name, 80) || null },
    expected, at: new Date().toISOString(),
  }, ok, hash);
};

Deno.serve(async (req) => { try { return await handle(req); } catch { return json(req, { error: "server_error" }, 500); } });
