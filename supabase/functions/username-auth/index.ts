// Supabase Edge Function: username-auth
// Configure secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Optional: MAHA_REQUIRE_CODE=on turns on the emailed sign-in code (see below). It stays off until the new
// sign-in page is live, so a page that does not know about the code is never locked out.
// Deploy with JWT verification disabled for this function only; this handler validates
// the requested operation and only returns a Supabase Auth session after password auth.
// Never log request bodies, passwords, auth tokens, codes, or recovery email addresses.
//
// Emailed sign-in code (when MAHA_REQUIRE_CODE=on):
//   1. sign_in: password is right, but this browser is not a trusted device (or its last code was over 30 days ago)
//      -> no session is returned. Supabase Auth emails a 6-digit code to the account address and we answer
//      { needs_code: true, challenge }.
//   2. verify_code: username + challenge + code (+ remember) -> the session, and with remember=true this device is
//      trusted for the next 30 days. The challenge lasts 10 minutes and allows 5 tries.
// The browser keeps a random device id; only its SHA-256 hash is stored.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("MAHA_ALLOWED_ORIGIN") || "https://maha-hub.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const TRUST_DAYS = 30;
const ADMIN_TRUST_DAYS = 14;   // an admin's Authenticator is trusted on a device for 14 days (then password + emailed code + Authenticator again)
const ADMIN_SESSION_HOURS = 12;
const jwtPart = (token: string, key: string): string => {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p[key] === "string" ? p[key] : "";
  } catch { return ""; }
};
const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
};
// a@b.com -> a***@b.com, so the page can say where the code went without showing the whole address
const maskEmail = (email: string): string => {
  const at = email.indexOf("@");
  if (at < 1) return "your email";
  // up to 4 letters of the name, never more than half of it (1 letter for a very short name); the stars have a fixed length so the length stays hidden
  const show = Math.max(1, Math.min(4, Math.floor(at / 2)));
  return email.slice(0, show) + "****" + email.slice(at);
};

// The browser sends the address of the page it came from. Only the addresses listed here are answered with that address;
// MAHA_ALLOWED_ORIGIN (comma separated) may add more. Every system has its own address (solutions., pms., sales., console., and the others when released).
const ALLOWED_ORIGINS = [...new Set([
  "https://maha-hub.com", "https://www.maha-hub.com", "https://solutions.maha-hub.com", "https://pms.maha-hub.com", "https://rebrand.maha-hub.com", "https://sales.maha-hub.com", "https://crm.maha-hub.com", "https://console.maha-hub.com", "https://connect.maha-hub.com", "https://booking.maha-hub.com", "https://reach.maha-hub.com",
  ...(Deno.env.get("MAHA_ALLOWED_ORIGIN") || "").split(",").map((x) => x.trim()).filter(Boolean),
])];
const withOrigin = (req: Request, res: Response): Response => {
  const origin = req.headers.get("Origin") || "";
  const h = new Headers(res.headers);
  h.set("Access-Control-Allow-Origin", ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]);
  h.append("Vary", "Origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
};

// With AUTH_SYSTEM_REDIRECTS=on the email links point at the system the person came from (the email hook then shows that system's own look).
const systemUrl = (req: Request, page: string): string | undefined => {
  if (Deno.env.get("AUTH_SYSTEM_REDIRECTS") !== "on") return undefined;
  const origin = req.headers.get("Origin") || "";
  return ALLOWED_ORIGINS.includes(origin) ? origin + page : undefined;
};

const handle = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "auth_not_configured" }, 503);
  const requireCode = (Deno.env.get("MAHA_REQUIRE_CODE") || "").toLowerCase() === "on";

  let body: {
    action?: unknown; username?: unknown; password?: unknown; app?: unknown;
    device_id?: unknown; challenge?: unknown; code?: unknown; remember?: unknown;
    ticket?: unknown; new_password?: unknown;
  };
  try { body = await req.json(); } catch { return json({ error: "invalid_request" }, 400); }

  // An admin passed the Authenticator on this device: the device is trusted for 14 days. The caller proves it with its own aal2 session.
  if (body.action === "trust_device") {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const dev = typeof body.device_id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(body.device_id) ? body.device_id : "";
    if (!token || !dev || jwtPart(token, "aal") !== "aal2") return json({ error: "not_allowed" }, 403);
    const adm = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: who, error: whoErr } = await adm.auth.getUser(token);
    if (whoErr || !who?.user) return json({ error: "not_allowed" }, 403);
    const { data: boss } = await adm.from("maha_platform_admins").select("active").eq("user_id", who.user.id).maybeSingle();
    if (!boss || (boss as { active?: boolean }).active === false) return json({ error: "not_allowed" }, 403);
    const { error: te } = await adm.rpc("maha_admin_trust_device", { p_user: who.user.id, p_device_hash: await sha256Hex(dev) });
    if (te) return json({ error: "unavailable" }, 503);
    return json({ ok: true, days: ADMIN_TRUST_DAYS });
  }

  const RESET_ACTIONS = ["reset_request", "reset_verify", "reset_set"];
  const action = body.action === "request_password_reset" ? "request_password_reset"
    : RESET_ACTIONS.includes(String(body.action)) ? String(body.action)
    : body.action === "verify_code" ? "verify_code" : "sign_in";
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || (action === "sign_in" && (password.length < 1 || password.length > 1024))) {
    return json({ error: "invalid_credentials" }, 401);
  }

  // Service role is used only server-side to resolve the private username mapping.
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Activity log (server-side, permanent). Best effort: it can never break a sign-in.
  const logEvent = (event: string, userId: string | null, ok: boolean, detail: string | null) => {
    try {
      const p = Promise.resolve(admin.rpc("maha_log_event", {
        p_actor_user: userId, p_actor_username: username, p_event: event, p_target: null,
        p_property_code: null, p_ok: ok, p_detail: detail,
      })).catch(() => undefined);
      (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(p);
    } catch { /* ignore */ }
  };
  const { data: identity, error: lookupError } = await admin
    .from("maha_login_identities")
    .select("user_id,recovery_email,auth_email,managed")
    .eq("username_normalized", username.toLowerCase())
    .maybeSingle();

  const resetAlert = async (userId: string) => {
    const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("AUTH_MAIL_FROM");
    if (!key || !from) return;
    const { data: info } = await admin.rpc("maha_reset_alert_info", { p_user: userId });
    const a = info as { username?: string; hotel?: string; is_owner?: boolean; count?: number; to?: string[]; hotel_mail?: string } | null;
    if (!a) return;
    const to = new Set<string>((a.to ?? []).filter(Boolean));
    if (a.hotel_mail) to.add(a.hotel_mail);
    if (a.is_owner) to.add(Deno.env.get("AUTH_ALERT_TO") || "support@maha-hub.com");   // the owner's own login: Maha Hub is told
    if (!to.size) return;
    const subject = `Password reset requested ${a.count} times today: ${a.username}`;
    const text = `The password reset for the login "${a.username}" at ${a.hotel} was requested ${a.count} times today.\n\nIf this was the person, nothing is needed. The password has not changed. If it was not, tell Maha Hub support.\n\nMaha Hub Group of Companies Limited`;
    const esc2 = (x: string) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:22px;background:#eceff0;border-radius:18px;color:#132b22"><div style="font-weight:800;letter-spacing:1px;color:#0A3020">MAHA HUB</div><h2 style="margin:14px 0 8px">Password reset asked ${a.count} times today</h2><p style="line-height:1.6;color:#41514a">The password reset for the login <b>${esc2(a.username || "")}</b> at <b>${esc2(a.hotel || "")}</b> was asked ${a.count} times today.</p><p style="line-height:1.6;color:#41514a">If this was the person, nothing is needed: the password has not changed. If it was not, please tell Maha Hub support.</p></div>`;
    await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [...to], subject, html, text }),
    });
    logEvent("password_reset_alert_sent", userId, true, null);
  };

  // ---- Forgot password with a 6-digit code (typed on the sign-in page). The old password keeps working until a new one is saved. ----
  if (action === "reset_request") {
    // the answer is always the same: it never tells whether the username exists, whether a limit was reached, or where the email went
    if (lookupError || !identity?.recovery_email) return json({ ok: true });
    // a login without a personal email (managed by the owner or Maha Hub) is never reset by email: the owner or Maha Hub sets a new password
    if (identity.managed) { logEvent("password_reset_code_refused", identity.user_id, false, "managed login"); return json({ ok: true }); }
    const { data: gate } = await admin.rpc("maha_reset_request", { p_user: identity.user_id });
    if (typeof gate === "string" && gate.startsWith("ok:")) {
      const rc = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      await rc.auth.resetPasswordForEmail(identity.auth_email || identity.recovery_email, {
        redirectTo: systemUrl(req, "/reset-password.html") || "https://solutions.maha-hub.com/reset-password.html",
      });
      logEvent("password_reset_code_sent", identity.user_id, true, null);
      // the 3rd request of a day: the owners of the hotel and the hotel email are told (for an owner's own login: Maha Hub is told)
      try { await resetAlert(identity.user_id); } catch { /* the reset itself never fails because of an alert */ }
    } else {
      logEvent("password_reset_code_refused", identity.user_id, false, gate === "wait" ? "asked again too soon" : "limit reached");
    }
    return json({ ok: true });
  }
  if (action === "reset_verify") {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (lookupError || !identity?.recovery_email || !/^\d{6}$/.test(code)) return json({ error: "code_wrong" }, 401);
    const { data: tr } = await admin.rpc("maha_reset_try", { p_user: identity.user_id });
    if (tr === "locked") { logEvent("password_reset_code_locked", identity.user_id, false, "too many wrong codes"); return json({ error: "code_locked" }, 401); }
    if (tr !== "ok") return json({ error: "code_expired" }, 401);
    const vc = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: vv, error: ve } = await vc.auth.verifyOtp({ email: identity.auth_email || identity.recovery_email, token: code, type: "recovery" });
    if (ve || !vv.session || vv.user?.id !== identity.user_id) {
      logEvent("password_reset_code_failed", identity.user_id, false, "wrong code");
      return json({ error: "code_wrong" }, 401);
    }
    // the code was right: the short-lived session it created is closed at once; only a one-time ticket goes back to the page
    try { await admin.auth.admin.signOut(vv.session.access_token, "local"); } catch { /* ignore */ }
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const ticket = Array.from(raw).map((x) => x.toString(16).padStart(2, "0")).join("");
    await admin.rpc("maha_reset_ticket_new", { p_user: identity.user_id, p_hash: await sha256Hex(ticket) });
    return json({ ok: true, ticket });
  }
  if (action === "reset_set") {
    const ticket = typeof body.ticket === "string" ? body.ticket : "";
    const np = typeof body.new_password === "string" ? body.new_password : "";
    if (lookupError || !identity || !/^[0-9a-f]{64}$/.test(ticket)) return json({ error: "ticket_invalid" }, 401);
    // the same rule as the page: 6+ characters, a capital, a small letter, a special character, two numbers, not the username
    const bad = np.length < 6 || np.length > 72 || !/[A-Z]/.test(np) || !/[a-z]/.test(np) || !/[!-\/:-@\[-`{-~]/.test(np) ||
      (np.match(/\d/g) || []).length < 2 || np.toLowerCase().includes(username.toLowerCase());
    if (bad) return json({ error: "password_weak" }, 422);
    const { data: uid } = await admin.rpc("maha_reset_ticket_use", { p_hash: await sha256Hex(ticket) });
    if (!uid || uid !== identity.user_id) return json({ error: "ticket_invalid" }, 401);
    const { error: ue } = await admin.auth.admin.updateUserById(identity.user_id, { password: np });
    if (ue) { logEvent("password_reset_failed", identity.user_id, false, "not saved"); return json({ error: "password_not_saved" }, 502); }
    await admin.rpc("maha_reset_done", { p_user: identity.user_id });
    logEvent("password_reset", identity.user_id, true, "code");
    return json({ ok: true });
  }

  // Keep password-reset responses identical for existing and unknown usernames.
  if (action === "request_password_reset") {
    if (!lookupError && identity?.recovery_email) {
      const recoveryClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      await recoveryClient.auth.resetPasswordForEmail(identity.auth_email || identity.recovery_email, {
        redirectTo: systemUrl(req, "/reset-password.html") || "https://solutions.maha-hub.com/reset-password.html",
      });
      logEvent("password_reset_requested", identity.user_id, true, null);
    }
    return json({ ok: true, message: "If the account exists, recovery instructions will be sent to its linked email." });
  }

  // Same response for unknown username and wrong password prevents username enumeration.
  if (lookupError || !identity?.recovery_email) return json({ error: "invalid_credentials" }, 401);

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Admin: 'limited' = this device is trusted for the Authenticator (the session may read, not change a hotel); 'needs_mfa' = the Authenticator step is required.
  // Not an admin: no field. The database gate (maha_admin_sessions) is what really limits the session; this only tells the page which screen to show.
  const sessionBody = async (data: {
    session: { access_token: string; refresh_token: string; expires_in: number; token_type: string };
    user: { id: string; email?: string } | null;
  }) => {
    let adminMode = "";
    try {
      const { data: boss } = await admin.from("maha_platform_admins").select("active").eq("user_id", identity.user_id).maybeSingle();
      if (boss && (boss as { active?: boolean }).active !== false) {
        adminMode = "needs_mfa";
        if (deviceId && jwtPart(data.session.access_token, "aal") !== "aal2") {
          const { data: ok } = await admin.rpc("maha_admin_device_ok", { p_user: identity.user_id, p_device_hash: await sha256Hex(deviceId), p_days: ADMIN_TRUST_DAYS });
          const sid = jwtPart(data.session.access_token, "session_id");
          if (ok === true && sid) {
            const { error: re } = await admin.rpc("maha_admin_register_session", { p_user: identity.user_id, p_session: sid, p_hours: ADMIN_SESSION_HOURS });
            if (!re) adminMode = "limited";
          }
        }
      }
    } catch { /* an error keeps the safe value: the Authenticator step is needed */ }
    return json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_in: data.session.expires_in,
      token_type: data.session.token_type,
      user: { id: data.user?.id, email: data.user?.email },
      ...(adminMode ? { admin_mode: adminMode } : {}),
    });
  };
  const deviceId = typeof body.device_id === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(body.device_id) ? body.device_id : "";

  // ---- step 2: the 6-digit code from the email ----
  if (action === "verify_code") {
    const challenge = typeof body.challenge === "string" ? body.challenge : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!requireCode || !deviceId || !/^[0-9a-f-]{36}$/i.test(challenge) || !/^\d{6}$/.test(code)) {
      return json({ error: "code_wrong" }, 401);
    }
    const deviceHash = await sha256Hex(deviceId);
    const { data: tryResult, error: tryError } = await admin.rpc("maha_login_challenge_try", {
      p_id: challenge, p_user: identity.user_id, p_device_hash: deviceHash,
    });
    if (tryError) return json({ error: "code_unavailable" }, 503);
    if (tryResult === "expired") return json({ error: "code_expired" }, 401);
    if (tryResult === "locked") {
      logEvent("sign_in_code_locked", identity.user_id, false, "too many wrong codes");
      return json({ error: "code_locked" }, 401);
    }
    if (tryResult !== "ok") return json({ error: "code_expired" }, 401);

    const { data: verified, error: verifyError } = await authClient.auth.verifyOtp({
      email: identity.auth_email || identity.recovery_email, token: code, type: "email",
    });
    if (verifyError || !verified.session || verified.user?.id !== identity.user_id) {
      logEvent("sign_in_code_failed", identity.user_id, false, "wrong code");
      return json({ error: "code_wrong" }, 401);
    }
    await admin.rpc("maha_login_challenge_done", { p_id: challenge, p_remember: body.remember === true });
    logEvent("sign_in", identity.user_id, true, body.remember === true ? "code, device registered" : "code");
    return await sessionBody({ session: verified.session, user: verified.user });
  }

  // ---- step 1: the password ----
  const { data, error } = await authClient.auth.signInWithPassword({
    email: identity.auth_email || identity.recovery_email,
    password,
  });

  if (error || !data.session || data.user?.id !== identity.user_id) {
    // only for a username that exists (unknown names are not logged), and the log throttles repeats
    logEvent("sign_in_failed", identity.user_id, false,
      (error as { code?: string } | null)?.code === "user_banned" ? "account disabled" : "wrong password");
    return json({ error: "invalid_credentials" }, 401);
  }

  // Company Sales (app = "crm"): only the active sales team and the provider may go on. A hotel user, a switched-off member or anyone
  // else is refused here, right after the password: no code is emailed and no session is kept.
  if (body.app === "crm") {
    const { data: member } = await admin.from("maha_crm_members").select("active").eq("user_id", identity.user_id).maybeSingle();
    const { data: boss } = await admin.from("maha_platform_admins").select("*").eq("user_id", identity.user_id).maybeSingle();
    const okMember = !!member && (member as { active?: boolean }).active === true;
    const okBoss = !!boss && (boss as { active?: boolean }).active !== false;
    if (!okMember && !okBoss) {
      try { await admin.auth.admin.signOut(data.session.access_token, "local"); } catch { /* ignore */ }
      logEvent("crm_sign_in_refused", identity.user_id, false, "not on the sales team");
      return json({ error: "not_allowed" }, 403);
    }
  }

  if (requireCode) {
    // A browser that does not send a device id cannot be trusted and cannot take part in the code step.
    if (!deviceId) return json({ error: "device_required" }, 409);
    const deviceHash = await sha256Hex(deviceId);
    const { data: trusted, error: trustError } = await admin.rpc("maha_device_trusted", {
      p_user: identity.user_id, p_device_hash: deviceHash, p_days: TRUST_DAYS,
    });
    if (trustError) return json({ error: "code_unavailable" }, 503);      // fail closed: never skip the check on an error
    if (trusted !== true) {
      // The password session is not handed out; it is closed again and the code is emailed.
      // scope "local": only this password session, never the person's other devices
      try { await admin.auth.admin.signOut(data.session.access_token, "local"); } catch { /* ignore */ }
      const { data: challenge, error: challengeError } = await admin.rpc("maha_login_challenge_new", {
        p_user: identity.user_id, p_device_hash: deviceHash,
      });
      if (challengeError || typeof challenge !== "string") return json({ error: "code_unavailable" }, 503);
      const mailClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: mailError } = await mailClient.auth.signInWithOtp({
        email: identity.auth_email || identity.recovery_email, options: { shouldCreateUser: false, emailRedirectTo: systemUrl(req, "/") },
      });
      if (mailError) {
        const limited = (mailError as { status?: number }).status === 429;
        logEvent("sign_in_code_not_sent", identity.user_id, false, limited ? "too many emails" : "email could not be sent");
        return json({ error: limited ? "code_rate_limited" : "code_not_sent" }, limited ? 429 : 503);
      }
      logEvent("sign_in_code_sent", identity.user_id, true, null);
      return json({ needs_code: true, challenge, sent_to: maskEmail(identity.recovery_email) });
    }
  }
  logEvent("sign_in", identity.user_id, true, null);
  return await sessionBody({ session: data.session, user: data.user });
};

Deno.serve(async (req) => withOrigin(req, await handle(req)));
