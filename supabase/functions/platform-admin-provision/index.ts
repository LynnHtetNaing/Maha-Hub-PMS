// Supabase Edge Function: platform-admin-provision
// Provider-only (platform owner) account administration. Hotel managers and owners cannot call this:
// the caller must be listed in maha_platform_admins, and every staff action is limited to
// organizations that caller owns.
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Keep this function JWT-protected. Never put service-role credentials in browser code.
//
// Actions (body.action; omitted = create_hotel):
//   create_hotel     organization_name|organization_id, property_name, property_code, username, email, role (username and email are optional TOGETHER: both empty = the property is created with no users, staff are added later with add_staff)
//   add_staff        property_code, username, email, role
//   set_active       username, active (boolean)     - disables/enables sign-in immediately
//   add_staff also takes managed:true (no email): the login gets a password (given, or made here and shown once); its sign-in code goes to the hotel main email
//   set_password     username, password (optional: empty = made here, shown once) - a new password for a managed login (no personal email); the person must change it at the next sign-in
//   reset_password   username                       - emails a set-password link to the staff member
//   rename_username  username, new_username
//   delete_hotel     property_code                  - moves the hotel to the Recycle bin (30 days) and locks its staff out
//   restore_hotel    property_code                  - brings it back (only within the 30 days)
//   purge_hotel      property_code                  - erases a hotel that is in the Recycle bin, with its staff logins
//   purge_expired    (nothing)                      - erases every hotel whose 30 days are over
//   create_chain     chain_name, chain_code         - a company that holds several hotels (code: 6-12 letters/numbers, unique)
//   rename_chain     chain_code, chain_name
//   move_hotel       property_code, chain_code      - into a chain; an empty chain_code makes the hotel stand-alone
//   set_access       username, property_code, allowed (boolean), role - which hotels one person may open (same chain only)
//   set_invoice_scope chain_code, scope ("hotel" = one tax-invoice series per hotel, "chain" = one series for the whole chain)
//   set_invoice_format property_code, mode ("standard"|"manual"), and for manual: prefix, start, min_digits, unlimited - the Tax Invoice Reference of one hotel
//                    (for a hotel in a chain with one series the format is kept for the whole chain)
//   change_staff_email username, new_email - the sign-in code and password-reset emails go to the new address; forgets trusted devices
//   forget_devices    username                       - the person is asked for a new sign-in code on every device
//   staff_signin_list property_code                  - staff of one hotel: masked email and the date of the last code check
//   (create_hotel also accepts chain_code: the new hotel joins that chain)
//   Admin team (Master admin only; every other admin is refused for every action):
//   invite_admin     username, email, name, all_hotels (boolean), hotels (codes, when not all) - creates a platform admin and emails a set-password link
//   admin_hotels     username, all_hotels (boolean), hotels (codes)
//   admin_set_active username, active (boolean)  - on/off; off also bans the sign-in so the person is signed out
//   resend_admin_invite username
//   remove_admin     username                    - erases the admin (never the Master)
//   admin_reset_mfa  username                    - the Authenticator of another admin is removed (lost or new phone) and their trusted devices are forgotten; the next sign-in shows a new QR code
//   forget_my_devices (nothing; every admin may do this for themselves) - the trusted devices of the caller are forgotten: the Authenticator is asked again on each device
//   Company Sales team (Master admin only; the team is not a hotel and has no hotel):
//   crm_add_member   username, email, name, dept ("Sales"|"Technician"), pct (0-100) - creates a sales team member, emails a set-password link and adds the person to Staff Credit (the CRM counts the KPI and the credit from it)
//   crm_set_active   username, active (boolean)  - on/off; off also bans the sign-in and marks the Staff Credit of the person Inactive
//   crm_reset_password username                  - emails a set-password link
//   crm_list         (nothing)                   - the team, with the department and credit % of each person
//
// Account creation order (so a failure never leaves partial data or a stray email):
//   1. create the auth user (confirmed, no email yet; fails if the email exists, so a pre-existing
//      account is never touched or deleted by the cleanup below)
//   2. one database transaction writes the tenant rows
//   3. only after that commits, send the set-password email
// If step 2 fails the auth user created in step 1 is deleted and no email has gone out.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("MAHA_ALLOWED_ORIGIN") || "https://maha-hub.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const USERNAME = /^[A-Za-z0-9._-]{3,40}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// the same password rule as the app: 6+ characters, a capital, a small letter, a special character, two numbers, not the username
const passwordOk = (pw: string, user: string) => pw.length >= 6 && pw.length <= 72 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[!-\/:-@\[-`{-~]/.test(pw) &&
  (pw.match(/\d/g) || []).length >= 2 && !pw.toLowerCase().includes(user.toLowerCase());
const makePassword = (): string => {
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick("ABCDEFGHJKLMNPQRSTUVWXYZ"), pick("abcdefghjkmnpqrstuvwxyz"), pick("!@#$%&*?"), pick("23456789"), pick("23456789")];
  const all = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  while (chars.length < 12) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
};
const CODE = /^[A-Z0-9_-]{2,24}$/;
const RESET_REDIRECT = "https://solutions.maha-hub.com/reset-password.html";
// With AUTH_SYSTEM_REDIRECTS=on the set-password link opens on the system it is for (the email hook then shows that system's own look).
const SYSTEM_RESET: Record<string, string> = { pms: "https://pms.maha-hub.com/reset-password.html", book: "https://solutions.maha-hub.com/reset-password.html?system=book", console: "https://console.maha-hub.com/reset-password.html", crm: "https://crm.maha-hub.com/reset-password.html" };
const resetRedirect = (system: string) => (Deno.env.get("AUTH_SYSTEM_REDIRECTS") === "on" && SYSTEM_RESET[system]) || RESET_REDIRECT;

// Reads one claim from a JWT. The token was already verified by Supabase Auth (getUser) before this is used.
function jwtClaim(token: string, name: string): string {
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    return String(JSON.parse(atob(padded))[name] ?? "");
  } catch {
    return "";
  }
}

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

const handle = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "provisioning_not_configured" }, 503);

  const tokenMatch = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return json({ error: "unauthorized" }, 401);

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: caller, error: callerError } = await authClient.auth.getUser(tokenMatch[1]);
  if (callerError || !caller.user) return json({ error: "unauthorized" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner, error: ownerError } = await admin
    .from("maha_platform_admins").select("*").eq("user_id", caller.user.id).maybeSingle();
  if (ownerError || !owner) return json({ error: "forbidden" }, 403);
  // before the Admin team migration the columns do not exist: the one provider is then the Master
  const ownerRow = owner as { active?: boolean; is_master?: boolean };
  if (ownerRow.active === false) return json({ error: "forbidden" }, 403);
  const isMaster = ownerRow.is_master !== false;
  const ownerId = caller.user.id;

  // Activity log (server-side, permanent). Logging is best effort: it can never break a request.
  const track = (p: Promise<unknown>) => {
    try { (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(p); } catch { /* ignore */ }
  };
  const { data: me } = await admin.from("maha_login_identities").select("username").eq("user_id", ownerId).maybeSingle();
  const actorName = (me as { username?: string } | null)?.username ?? "provider";
  const audit = (event: string, target: string | null, property: string | null, ok: boolean, detail: string | null) =>
    Promise.resolve(admin.rpc("maha_log_event", {
      p_actor_user: ownerId, p_actor_username: actorName, p_event: event, p_target: target,
      p_property_code: property, p_ok: ok, p_detail: detail,
    })).catch(() => undefined);
  // Two-factor gate: the provider must have an authenticator enrolled AND have passed the 6-digit step in this session.
  const { data: hasMfa, error: mfaError } = await admin.rpc("maha_has_verified_mfa", { p_user: ownerId });
  if (mfaError) return json({ error: "mfa_check_failed" }, 502);
  if (!hasMfa) { track(audit("mfa_blocked", null, null, false, "mfa_enrollment_required")); return json({ error: "mfa_enrollment_required" }, 403); }
  if (jwtClaim(tokenMatch[1], "aal") !== "aal2") { track(audit("mfa_blocked", null, null, false, "mfa_required")); return json({ error: "mfa_required" }, 403); }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_request" }, 400); }

  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const action = typeof body.action === "string" ? body.action : "create_hotel";
  const username = str("username");
  const email = str("email").toLowerCase();
  const role = body.role === "property_admin" ? "property_admin" : "staff";

  // Every answer below goes through respond(): it writes the activity-log entry, then returns the response.
  const respond = (resBody: unknown, status = 200): Response => {
    try {
      const b = (resBody ?? {}) as Record<string, unknown>;
      const ok = status < 400;
      const err = typeof b.error === "string" ? b.error : "";
      const property = str("property_code").toUpperCase() || null;
      const target = action === "rename_username" ? `${username}>${str("new_username")}`
        : ["create_hotel", "create_booking_property", "delete_hotel", "restore_hotel", "purge_hotel", "set_invoice_format"].includes(action) ? property
        : ["create_chain", "rename_chain", "set_invoice_scope"].includes(action) ? str("chain_code").toUpperCase()
        : action === "move_hotel" ? property
        : action === "set_access" ? `${username}@${property ?? ""}`
        : action === "purge_expired" ? null : username;
      let event = "";
      let detail = ok ? "" : err;
      if (action === "create_hotel") event = ok ? "hotel_created" : "hotel_create_failed";
      else if (action === "create_booking_property") event = ok ? "booking_property_created" : "booking_property_create_failed";
      else if (action === "add_staff") event = ok ? "staff_added" : "staff_add_failed";
      else if (action === "set_active") event = ok ? (b.active ? "staff_enabled" : "staff_disabled") : "staff_status_failed";
      else if (action === "reset_password") event = ok ? "password_reset_sent" : "password_reset_failed";
      else if (action === "set_password") event = ok ? "password_set_by_admin" : "password_set_failed";   // the password itself is never logged
      else if (action === "rename_username") event = ok ? "username_changed" : "username_change_failed";
      else if (action === "delete_hotel") event = ok ? "hotel_deleted" : "hotel_delete_failed";
      else if (action === "restore_hotel") event = ok ? "hotel_restored" : "hotel_restore_failed";
      else if (action === "purge_hotel") event = ok ? "hotel_purged" : "hotel_purge_failed";
      else if (action === "purge_expired") event = ok ? "expired_hotels_purged" : "expired_purge_failed";
      else if (action === "create_chain") event = ok ? "chain_created" : "chain_create_failed";
      else if (action === "rename_chain") event = ok ? "chain_renamed" : "chain_rename_failed";
      else if (action === "move_hotel") event = ok ? "hotel_moved" : "hotel_move_failed";
      else if (action === "set_invoice_scope") event = ok ? "invoice_series_changed" : "invoice_series_change_failed";
      else if (action === "set_invoice_format") event = ok ? "invoice_format_changed" : "invoice_format_change_failed";
      else if (action === "set_access") event = ok ? (b.allowed ? "hotel_access_granted" : "hotel_access_removed") : "hotel_access_failed";
      else if (action === "change_staff_email") event = ok ? "staff_email_changed" : "staff_email_change_failed";   // the address itself is never logged
      else if (action === "crm_add_member") event = ok ? "crm_member_added" : "crm_member_add_failed";
      else if (action === "crm_set_active") event = ok ? (b.active ? "crm_member_enabled" : "crm_member_disabled") : "crm_member_status_failed";
      else if (action === "crm_reset_password") event = ok ? "crm_password_reset_sent" : "crm_password_reset_failed";
      else if (action === "invite_admin") event = ok ? "admin_invited" : "admin_invite_failed";
      else if (action === "admin_hotels") event = ok ? "admin_hotels_changed" : "admin_hotels_failed";
      else if (action === "admin_set_active") event = ok ? (b.active ? "admin_enabled" : "admin_disabled") : "admin_status_failed";
      else if (action === "resend_admin_invite") event = ok ? "admin_invite_resent" : "admin_invite_resend_failed";
      else if (action === "remove_admin") event = ok ? "admin_removed" : "admin_remove_failed";
      else if (action === "admin_reset_mfa") event = ok ? "admin_authenticator_reset" : "admin_authenticator_reset_failed";
      else if (action === "forget_my_devices") event = ok ? "admin_devices_forgotten" : "admin_devices_forget_failed";
      else if (action === "forget_devices") event = ok ? "trusted_devices_reset" : "trusted_devices_reset_failed";
      if (ok && b.invitation_sent === false) detail = "email not sent: " + String(b.invitation_error ?? "");
      if (ok && action === "create_hotel") detail = (detail ? detail + "; " : "") + (username ? "owner " + username : "no owner yet");
      if (ok && action === "set_invoice_scope") detail = b.invoice_scope === "chain" ? "one series for the whole chain" : "one series per hotel";
      if (ok && action === "set_invoice_format") detail = b.invoice_mode === "manual" ? "Manual" : "Standard";
      if (ok && action === "move_hotel") detail = "to " + (str("chain_code").toUpperCase() || "stand-alone");
      if (event) track(audit(event, target, property, ok, detail || null));
    } catch { /* logging must never break the request */ }
    return json(resBody, status);
  };

  // Every admin may forget their own trusted devices (the Authenticator is then asked again on each device).
  if (action === "forget_my_devices") {
    const { error } = await admin.rpc("maha_admin_forget_devices", { p_user: ownerId });
    if (error) return respond({ error: "provisioning_failed" }, 502);
    return respond({ ok: true });
  }

  // Only the Master admin may use any action (they all create or change accounts and hotels of the Master).
  if (!isMaster) return respond({ error: "master_only" }, 403);

  let mailError = "";   // reason the last email was refused (e.g. over_email_send_rate_limit); never includes addresses
  const sendSetPasswordEmail = async (to: string, system = "pms", userId?: string) => {
    const { error } = await authClient.auth.resetPasswordForEmail(await authEmailFor(to, userId), { redirectTo: resetRedirect(system) });
    mailError = error ? String((error as { code?: string }).code || error.status || "email_failed") : "";
    return !error;
  };
  const usernameTaken = async (name: string) => {
    const { data } = await admin.from("maha_login_identities").select("user_id")
      .eq("username_normalized", name.toLowerCase()).maybeSingle();
    return !!data;
  };
  // Creates the auth user, runs the DB step, and removes the auth user again if the DB step fails.
  // One email address can have a login in more than one system. Supabase Auth allows one account per address, so a login on an address that is
  // already taken gets a private sign-in address (u-<random>@accounts.maha-hub.invalid, nobody can receive mail on it); its real address stays in
  // maha_login_identities.recovery_email and every sign-in code / set-password email is sent there (see migration 035 and auth-email-hook).
  const createAuthUser = async (mail: string, uname: string) => {
    let alias = "";
    let r = await admin.auth.admin.createUser({ email: mail, email_confirm: true, user_metadata: { maha_username: uname } });
    if (r.error && String((r.error as { code?: string }).code ?? "") === "email_exists") {
      alias = `u-${crypto.randomUUID()}@accounts.maha-hub.invalid`;
      r = await admin.auth.admin.createUser({ email: alias, email_confirm: true, user_metadata: { maha_username: uname } });
    }
    return { user: r.data?.user ?? null, error: r.error, alias };
  };
  // the address Supabase Auth knows a login by (the private one when it has one), for the emails Supabase Auth sends
  const authEmailFor = async (to: string, userId?: string): Promise<string> => {
    if (!userId) return to;
    const { data } = await admin.from("maha_login_identities").select("auth_email").eq("user_id", userId).maybeSingle();
    return (data as { auth_email?: string | null } | null)?.auth_email || to;
  };
  const createAccountThen = async (
    runDb: (userId: string) => Promise<{ data: unknown; error: { code?: string } | null }>,
  ) => {
    const { user: createdUser, error: createError, alias } = await createAuthUser(email, username);
    if (createError || !createdUser) return { ok: false as const, response: json({ error: "account_create_failed" }, 400) };
    const userId = createdUser.id;
    const ran = await runDb(userId);
    const data = ran.data;
    let error = ran.error as { code?: string } | null;
    if (!error && data && alias) {
      const { error: aliasError } = await admin.from("maha_login_identities").update({ auth_email: alias }).eq("user_id", userId);
      if (aliasError) error = { code: aliasError.code };
    }
    if (error || !data) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
      const dup = error?.code === "23505";
      const denied = error?.code === "42501";
      return {
        ok: false as const,
        response: json({
          error: dup ? "duplicate_property_or_username" : denied ? "forbidden" : "provisioning_failed",
          cleanup_failed: deleteError ? true : undefined,
        }, dup ? 409 : denied ? 403 : 400),
      };
    }
    return { ok: true as const, userId, data };
  };

  // ------------------------------------------------------ create_booking_property
  // Booking-only properties have a tenant identity and cloud records, but no PMS user or membership.
  if (action === "create_booking_property") {
    const organizationName = str("organization_name");
    const propertyName = str("property_name");
    const propertyCode = str("property_code").toUpperCase();
    if (organizationName.length < 2 || organizationName.length > 160 ||
        propertyName.length < 2 || propertyName.length > 160 || !CODE.test(propertyCode)) {
      return respond({ error: "invalid_fields" }, 400);
    }
    const { data: codeTaken } = await admin.from("maha_properties").select("id")
      .eq("property_code", propertyCode).maybeSingle();
    if (codeTaken) return respond({ error: "property_code_taken" }, 409);
    const { data, error } = await admin.rpc("maha_provision_booking_property", {
      p_org_id: null, p_org_name: organizationName, p_owner: ownerId,
      p_property_name: propertyName, p_property_code: propertyCode,
    });
    if (error || !data) {
      const duplicate = error?.code === "23505";
      return respond({ error: duplicate ? "property_code_taken" : error?.code === "42501" ? "forbidden" : "provisioning_failed" }, duplicate ? 409 : error?.code === "42501" ? 403 : 400);
    }
    const ids = data as { organization_id: string; property_id: string };
    return respond({ ok: true, organization_id: ids.organization_id, property_id: ids.property_id, pms_enabled: false }, 201);
  }

  // ---------------------------------------------------------------- create_hotel
  if (action === "create_hotel") {
    let requestedOrgId = str("organization_id");
    const chainCode = str("chain_code").toUpperCase();
    if (chainCode) {
      // the new hotel joins an existing chain of this provider
      const { data: chain } = await admin.from("maha_organizations").select("id,owner_user_id").eq("chain_code", chainCode).maybeSingle();
      if (!chain || chain.owner_user_id !== ownerId) return respond({ error: "chain_not_found" }, 404);
      requestedOrgId = chain.id as string;
    }
    const organizationName = str("organization_name");
    const propertyName = str("property_name");
    const propertyCode = str("property_code").toUpperCase();
    const hasOwner = !!(username || email);
    if ((!requestedOrgId && (organizationName.length < 2 || organizationName.length > 160)) ||
        (requestedOrgId && !UUID.test(requestedOrgId)) ||
        propertyName.length < 2 || propertyName.length > 160 ||
        !CODE.test(propertyCode) || (hasOwner && (!USERNAME.test(username) || !EMAIL.test(email) || email.length > 254))) {
      return respond({ error: "invalid_fields" }, 400);
    }
    const { data: codeTaken } = await admin.from("maha_properties").select("id").eq("property_code", propertyCode).maybeSingle();
    if (codeTaken) return respond({ error: "property_code_taken" }, 409);
    if (hasOwner && await usernameTaken(username)) return respond({ error: "username_taken" }, 409);

    if (!hasOwner) {
      // no owner login yet: only the organization (when new) and the property are created
      let orgId = requestedOrgId;
      let madeOrg = false;
      if (!orgId) {
        const { data: o, error: oe } = await admin.from("maha_organizations").insert({ name: organizationName, owner_user_id: ownerId }).select("id").single();
        if (oe || !o) return respond({ error: "provisioning_failed" }, 400);
        orgId = o.id as string; madeOrg = true;
      } else {
        const { data: o } = await admin.from("maha_organizations").select("id").eq("id", orgId).eq("owner_user_id", ownerId).maybeSingle();
        if (!o) return respond({ error: "forbidden" }, 403);
      }
      const { data: p, error: pe } = await admin.from("maha_properties").insert({ organization_id: orgId, name: propertyName, property_code: propertyCode }).select("id").single();
      if (pe || !p) {
        if (madeOrg) await admin.from("maha_organizations").delete().eq("id", orgId);
        return respond({ error: pe?.code === "23505" ? "duplicate_property_or_username" : "provisioning_failed" }, pe?.code === "23505" ? 409 : 400);
      }
      return respond({ ok: true, organization_id: orgId, property_id: p.id, role, no_owner: true }, 201);
    }

    const result = await createAccountThen(async (userId) => {
      const r = await admin.rpc("maha_provision_hotel", {
        p_org_id: requestedOrgId || null,
        p_org_name: requestedOrgId ? null : organizationName,
        p_owner: ownerId,
        p_property_name: propertyName,
        p_property_code: propertyCode,
        p_user_id: userId,
        p_username: username,
        p_email: email,
        p_role: role,
      });
      return { data: r.data, error: r.error };
    });
    if (!result.ok) return result.response;
    const ids = result.data as { organization_id: string; property_id: string };
    return respond({
      ok: true, organization_id: ids.organization_id, property_id: ids.property_id, username, role,
      invitation_sent: await sendSetPasswordEmail(email, "pms", result.userId),
      invitation_error: mailError || undefined,
    }, 201);
  }

  // ---------------------------------------------------------------- add_staff
  if (action === "add_staff") {
    const propertyCode = str("property_code").toUpperCase();
    const managedNew = body.managed === true;
    if (!CODE.test(propertyCode) || !USERNAME.test(username) || (!managedNew && (!EMAIL.test(email) || email.length > 254))) {
      return respond({ error: "invalid_fields" }, 400);
    }
    const { data: property } = await admin.from("maha_properties").select("id,organization_id,main_email")
      .eq("property_code", propertyCode).maybeSingle();
    if (!property) return respond({ error: "property_not_found" }, 404);
    const { data: org } = await admin.from("maha_organizations").select("owner_user_id")
      .eq("id", property.organization_id).maybeSingle();
    if (!org || org.owner_user_id !== ownerId) return respond({ error: "forbidden" }, 403);
    if (await usernameTaken(username)) return respond({ error: "username_taken" }, 409);

    // a login without a personal email: the hotel email receives its sign-in codes; the password is set here (shown once)
    if (managedNew) {
      const hotelMail = String((property as { main_email?: string | null }).main_email || "");
      if (!EMAIL.test(hotelMail)) return respond({ error: "hotel_email_missing" }, 409);
      const given = str("password");
      if (given && !passwordOk(given, username)) return respond({ error: "password_weak" }, 422);
      const pw = given || makePassword();
      const alias = `u-${crypto.randomUUID()}@accounts.maha-hub.invalid`;
      const cu = await admin.auth.admin.createUser({ email: alias, password: pw, email_confirm: true, user_metadata: { maha_username: username, must_change_password: true } });
      if (cu.error || !cu.data?.user) return respond({ error: "account_create_failed" }, 400);
      const uid = cu.data.user.id;
      const pr = await admin.rpc("maha_provision_staff", {
        p_property_id: property.id, p_owner: ownerId, p_user_id: uid,
        p_username: username, p_email: hotelMail, p_role: role,
      });
      const fl = pr.error ? null : await admin.from("maha_login_identities").update({ auth_email: alias, managed: true }).eq("user_id", uid);
      if (pr.error || !pr.data || fl?.error) {
        await admin.auth.admin.deleteUser(uid);
        return respond({ error: "provisioning_failed" }, 400);
      }
      return respond({ ok: true, property_id: property.id, username, role, managed: true, password: pw }, 201);
    }

    const result = await createAccountThen(async (userId) => {
      const r = await admin.rpc("maha_provision_staff", {
        p_property_id: property.id, p_owner: ownerId, p_user_id: userId,
        p_username: username, p_email: email, p_role: role,
      });
      return { data: r.data, error: r.error };
    });
    if (!result.ok) return result.response;
    const targetSystem = str("system") === "book" ? "book" : "pms";
    const sent = await sendSetPasswordEmail(email, targetSystem, result.userId);
    return respond({ ok: true, property_id: property.id, username, role, system: targetSystem, invitation_sent: sent, invitation_error: mailError || undefined }, 201);
  }

  // ---------------------------------------------------------------- set_password (managed logins only)
  if (action === "set_password") {
    if (!USERNAME.test(username)) return respond({ error: "invalid_fields" }, 400);
    const { data: st } = await admin.rpc("maha_owned_staff", { p_owner: ownerId, p_username: username });
    const uid = (st as { user_id?: string } | null)?.user_id;
    if (!uid) return respond({ error: "staff_not_found" }, 404);
    const { data: idn } = await admin.from("maha_login_identities").select("managed").eq("user_id", uid).maybeSingle();
    if (!(idn as { managed?: boolean } | null)?.managed) return respond({ error: "not_managed" }, 409);   // a login with a personal email is reset by the person (Forgot password) or by the emailed link
    const given = str("password");
    if (given && !passwordOk(given, username)) return respond({ error: "password_weak" }, 422);
    const pw = given || makePassword();
    const { error: ue } = await admin.auth.admin.updateUserById(uid, { password: pw, user_metadata: { maha_username: username, must_change_password: true } });
    if (ue) return respond({ error: "password_not_saved" }, 502);
    await admin.rpc("maha_reset_done", { p_user: uid });   // every other session of the person ends
    return respond({ ok: true, password: pw });
  }

  // ---------------------------------------------------------------- staff look-ups (all owner-scoped)
  if (action === "set_active" || action === "reset_password" || action === "rename_username") {
    if (!USERNAME.test(username)) return respond({ error: "invalid_fields" }, 400);

    if (action === "reset_password") {
      const { data, error } = await admin.rpc("maha_owned_staff", { p_owner: ownerId, p_username: username });
      if (error || !data) return respond({ error: "staff_not_found" }, 404);
      const targetSystem = str("system") === "book" ? "book" : "pms";
      const sent = await sendSetPasswordEmail((data as { recovery_email: string }).recovery_email, targetSystem, (data as { user_id: string }).user_id);
      return respond({ ok: true, invitation_sent: sent, invitation_error: mailError || undefined });
    }

    if (action === "set_active") {
      if (typeof body.active !== "boolean") return respond({ error: "invalid_fields" }, 400);
      const active = body.active as boolean;
      const { data: userId, error } = await admin.rpc("maha_set_staff_active", {
        p_owner: ownerId, p_username: username, p_active: active,
      });
      if (error || !userId) return respond({ error: "staff_not_found" }, 404);
      // Database access is already cut or restored. The ban also stops token refresh and new sign-ins.
      const { error: banError } = await admin.auth.admin.updateUserById(userId as string, {
        ban_duration: active ? "none" : "876000h",
      });
      if (banError) return respond({ error: "ban_update_failed", database_updated: true }, 502);
      return respond({ ok: true, active });
    }

    const newUsername = str("new_username");
    if (!USERNAME.test(newUsername)) return respond({ error: "invalid_fields" }, 400);
    if (await usernameTaken(newUsername)) return respond({ error: "username_taken" }, 409);
    const { data: userId, error } = await admin.rpc("maha_rename_staff", {
      p_owner: ownerId, p_username: username, p_new_username: newUsername,
    });
    if (error || !userId) {
      return respond({ error: error?.code === "23505" ? "username_taken" : "staff_not_found" }, error?.code === "23505" ? 409 : 404);
    }
    return respond({ ok: true, username: newUsername });
  }

  // ---------------------------------------------------------------- Sign-in security (all owner-scoped)
  if (action === "change_staff_email" || action === "forget_devices" || action === "staff_signin_list") {
    const signinError = (e: { code?: string; message?: string } | null) => {
      const m = String(e?.message ?? "");
      if (m.includes("invalid-email")) return respond({ error: "invalid_email" }, 400);
      if (m.includes("email-taken") || e?.code === "23505") return respond({ error: "email_taken" }, 409);
      if (m.includes("staff-not-found") || e?.code === "P0002") return respond({ error: "staff_not_found" }, 404);
      if (m.includes("property-not-owned") || m.includes("not-allowed") || e?.code === "42501") return respond({ error: "forbidden" }, 403);
      return respond({ error: "signin_failed" }, 502);
    };

    if (action === "staff_signin_list") {
      const code = str("property_code").toUpperCase();
      if (!CODE.test(code)) return respond({ error: "invalid_fields" }, 400);
      const { data: hotel } = await admin.from("maha_properties").select("id").eq("property_code", code).maybeSingle();
      if (!hotel) return respond({ error: "property_not_found" }, 404);
      const { data, error } = await admin.rpc("maha_staff_signin_overview", { p_owner: ownerId, p_property_id: hotel.id });
      if (error) return signinError(error);
      return respond({ ok: true, staff: Array.isArray(data) ? data : [] });
    }

    if (!USERNAME.test(username)) return respond({ error: "invalid_fields" }, 400);

    if (action === "forget_devices") {
      const { data: staff, error: staffError } = await admin.rpc("maha_owned_staff", { p_owner: ownerId, p_username: username });
      const staffId = (staff as { user_id?: string } | null)?.user_id;
      if (staffError || !staffId) return signinError(staffError ?? { message: "staff-not-found" });
      const { data: forgotten, error } = await admin.rpc("maha_reset_trusted_devices", { p_user: staffId });
      if (error) return signinError(error);
      return respond({ ok: true, devices_forgotten: Number(forgotten) || 0 });
    }

    // change_staff_email
    const newEmail = str("new_email").toLowerCase();
    if (!EMAIL.test(newEmail) || newEmail.length > 254) return respond({ error: "invalid_email" }, 400);
    // 1. the database checks everything and, in one transaction, writes the new address, forgets the trusted devices and ends the sessions
    const { data: changed, error: changeError } = await admin.rpc("maha_change_staff_email", {
      p_owner: ownerId, p_username: username, p_new_email: newEmail,
    });
    if (changeError || !changed) return signinError(changeError);
    const done = changed as { user_id: string; old_email: string; masked_new: string };
    { const { data: idn } = await admin.from("maha_login_identities").select("auth_email").eq("user_id", done.user_id).maybeSingle();
      if ((idn as { auth_email?: string | null } | null)?.auth_email) return respond({ ok: true, masked_email: done.masked_new }); }   // it signs in by its private address: only the real address changed
    // 2. the sign-in account (Supabase Auth) gets the same address; if that fails the old address is put back, so nothing stays half-changed
    const { error: authError } = await admin.auth.admin.updateUserById(done.user_id, { email: newEmail, email_confirm: true });
    if (authError && String((authError as { code?: string }).code ?? "") === "email_exists") {
      // the address already belongs to another login: this login keeps working under a private sign-in address
      const alias = `u-${crypto.randomUUID()}@accounts.maha-hub.invalid`;
      const { error: aliasAuthError } = await admin.auth.admin.updateUserById(done.user_id, { email: alias, email_confirm: true });
      if (!aliasAuthError) {
        const { error: aliasSetError } = await admin.from("maha_login_identities").update({ auth_email: alias }).eq("user_id", done.user_id);
        if (!aliasSetError) return respond({ ok: true, masked_email: done.masked_new });
      }
    }
    if (authError) {
      const { error: revertError } = await admin.rpc("maha_change_staff_email", {
        p_owner: ownerId, p_username: username, p_new_email: done.old_email,
      });
      const taken = String((authError as { code?: string }).code ?? "") === "email_exists";
      return respond({ error: taken ? "email_taken" : "email_update_failed", reverted: revertError ? false : true }, taken ? 409 : 502);
    }
    return respond({ ok: true, masked_email: done.masked_new });
  }

  // ---------------------------------------------------------------- Recycle bin
  if (action === "delete_hotel" || action === "restore_hotel" || action === "purge_hotel" || action === "purge_expired") {
    const lockAccounts = async (ids: unknown, ban: boolean) => {
      let failed = 0;
      for (const id of Array.isArray(ids) ? ids : []) {
        if (typeof id !== "string" || !UUID.test(id)) continue;
        const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: ban ? "876000h" : "none" });
        if (error) failed++;
      }
      return failed;
    };
    const removeAccounts = async (ids: unknown) => {
      let removed = 0;
      let failed = 0;
      for (const id of Array.isArray(ids) ? ids : []) {
        if (typeof id !== "string" || !UUID.test(id)) continue;
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) failed++; else removed++;
      }
      return { removed, failed };
    };
    const recycleError = (e: { code?: string; message?: string } | null) => {
      const m = String(e?.message ?? "");
      if (m.includes("already-deleted")) return respond({ error: "already_deleted" }, 409);
      if (m.includes("not-restorable")) return respond({ error: "not_restorable" }, 409);
      if (m.includes("not-deleted")) return respond({ error: "not_deleted" }, 409);
      if (e?.code === "42501") return respond({ error: "forbidden" }, 403);
      return respond({ error: "recycle_failed" }, 502);
    };

    if (action === "purge_expired") {
      const { data: expired, error: expiredError } = await admin.rpc("maha_recycle_expired", { p_owner: ownerId });
      if (expiredError) return recycleError(expiredError);
      let purged = 0;
      let accountsFailed = 0;
      for (const id of Array.isArray(expired) ? expired : []) {
        if (typeof id !== "string" || !UUID.test(id)) continue;
        const { data, error } = await admin.rpc("maha_purge_hotel", { p_owner: ownerId, p_property_id: id });
        if (error || !data) continue;
        purged++;
        accountsFailed += (await removeAccounts((data as { orphan_user_ids?: unknown }).orphan_user_ids)).failed;
      }
      return respond({ ok: true, purged, cleanup_failed: accountsFailed > 0 ? true : undefined });
    }

    const code = str("property_code").toUpperCase();
    if (!CODE.test(code)) return respond({ error: "invalid_fields" }, 400);
    const { data: hotel } = await admin.from("maha_properties").select("id,organization_id")
      .eq("property_code", code).maybeSingle();
    if (!hotel) return respond({ error: "property_not_found" }, 404);
    const { data: hotelOrg } = await admin.from("maha_organizations").select("owner_user_id")
      .eq("id", hotel.organization_id).maybeSingle();
    if (!hotelOrg || hotelOrg.owner_user_id !== ownerId) return respond({ error: "forbidden" }, 403);

    if (action === "delete_hotel") {
      const { data, error } = await admin.rpc("maha_recycle_hotel", { p_owner: ownerId, p_property_id: hotel.id, p_days: 30 });
      if (error || !data) return recycleError(error);
      const r = data as { purge_at?: string; staff_user_ids?: unknown };
      // Database access is already cut for everyone. The ban also stops new sign-ins and token refresh.
      const failed = await lockAccounts(r.staff_user_ids, true);
      return respond({ ok: true, purge_at: r.purge_at, lockout_incomplete: failed > 0 ? true : undefined });
    }
    if (action === "restore_hotel") {
      const { data, error } = await admin.rpc("maha_restore_hotel", { p_owner: ownerId, p_property_id: hotel.id });
      if (error || !data) return recycleError(error);
      const failed = await lockAccounts((data as { staff_user_ids?: unknown }).staff_user_ids, false);
      return respond({ ok: true, unlock_incomplete: failed > 0 ? true : undefined });
    }
    const { data, error } = await admin.rpc("maha_purge_hotel", { p_owner: ownerId, p_property_id: hotel.id });
    if (error || !data) return recycleError(error);
    const gone = await removeAccounts((data as { orphan_user_ids?: unknown }).orphan_user_ids);
    return respond({ ok: true, accounts_removed: gone.removed, cleanup_failed: gone.failed > 0 ? true : undefined });
  }

  // ---------------------------------------------------------------- Chains (groups of hotels)
  if (action === "create_chain" || action === "rename_chain" || action === "move_hotel" || action === "set_access" || action === "set_invoice_scope") {
    const chainError = (e: { code?: string; message?: string } | null) => {
      const m = String(e?.message ?? "");
      if (e?.code === "23505") return respond({ error: "chain_code_taken" }, 409);
      if (m.includes("invalid-chain") || m.includes("invalid-scope")) return respond({ error: "invalid_fields" }, 400);
      if (m.includes("chain-not-found")) return respond({ error: "chain_not_found" }, 404);
      if (m.includes("shared-staff")) return respond({ error: "staff_shared" }, 409);
      if (m.includes("same-chain")) return respond({ error: "already_there" }, 409);
      if (m.includes("hotel-deleted")) return respond({ error: "hotel_deleted" }, 409);
      if (m.includes("different-chain")) return respond({ error: "different_chain" }, 409);
      if (m.includes("property-not-owned")) return respond({ error: "property_not_found" }, 404);
      if (m.includes("staff-not-found") || e?.code === "P0002") return respond({ error: "staff_not_found" }, 404);
      if (e?.code === "42501") return respond({ error: "forbidden" }, 403);
      return respond({ error: "chain_failed" }, 502);
    };
    const chainCode = str("chain_code").toUpperCase();
    const CHAIN = /^[A-Z0-9]{6,12}$/;
    const chainOf = async (code: string) => {
      const { data } = await admin.from("maha_organizations").select("id,owner_user_id").eq("chain_code", code).maybeSingle();
      return data && data.owner_user_id === ownerId ? (data.id as string) : null;
    };
    const hotelOf = async (code: string) => {
      const { data: hotel } = await admin.from("maha_properties").select("id,organization_id").eq("property_code", code).maybeSingle();
      if (!hotel) return null;
      const { data: org } = await admin.from("maha_organizations").select("owner_user_id").eq("id", hotel.organization_id).maybeSingle();
      return org && org.owner_user_id === ownerId ? (hotel.id as string) : null;
    };

    if (action === "create_chain") {
      const name = str("chain_name");
      if (name.length < 2 || name.length > 160 || !CHAIN.test(chainCode)) return respond({ error: "invalid_fields" }, 400);
      const { data, error } = await admin.rpc("maha_create_chain", { p_owner: ownerId, p_name: name, p_code: chainCode });
      if (error || !data) return chainError(error);
      return respond({ ok: true, ...(data as Record<string, unknown>) }, 201);
    }
    if (action === "rename_chain") {
      const name = str("chain_name");
      if (name.length < 2 || name.length > 160 || !CHAIN.test(chainCode)) return respond({ error: "invalid_fields" }, 400);
      const org = await chainOf(chainCode);
      if (!org) return respond({ error: "chain_not_found" }, 404);
      const { data, error } = await admin.rpc("maha_rename_chain", { p_owner: ownerId, p_org: org, p_name: name });
      if (error || !data) return chainError(error);
      return respond({ ok: true });
    }
    if (action === "set_invoice_scope") {
      const scope = str("scope");
      if (!CHAIN.test(chainCode) || (scope !== "hotel" && scope !== "chain")) return respond({ error: "invalid_fields" }, 400);
      const org = await chainOf(chainCode);
      if (!org) return respond({ error: "chain_not_found" }, 404);
      const { data, error } = await admin.rpc("maha_set_invoice_scope", { p_owner: ownerId, p_org: org, p_scope: scope });
      if (error || !data) return chainError(error);
      return respond({ ok: true, invoice_scope: scope });
    }
    if (action === "move_hotel") {
      const code = str("property_code").toUpperCase();
      if (!CODE.test(code) || (chainCode && !CHAIN.test(chainCode))) return respond({ error: "invalid_fields" }, 400);
      const hotel = await hotelOf(code);
      if (!hotel) return respond({ error: "property_not_found" }, 404);
      let target: string | null = null;
      if (chainCode) {
        target = await chainOf(chainCode);
        if (!target) return respond({ error: "chain_not_found" }, 404);
      }
      const { data, error } = await admin.rpc("maha_move_hotel", { p_owner: ownerId, p_property_id: hotel, p_target_org: target });
      if (error || !data) return chainError(error);
      return respond({ ok: true });
    }
    // set_access
    const code = str("property_code").toUpperCase();
    if (!USERNAME.test(username) || !CODE.test(code) || typeof body.allowed !== "boolean") return respond({ error: "invalid_fields" }, 400);
    const hotel = await hotelOf(code);
    if (!hotel) return respond({ error: "property_not_found" }, 404);
    const { data, error } = await admin.rpc("maha_set_hotel_access", {
      p_owner: ownerId, p_username: username, p_property_id: hotel, p_allowed: body.allowed,
      p_role: body.role === "property_admin" ? "property_admin" : "staff",
    });
    if (error || !data) return chainError(error);
    return respond({ ok: true, allowed: body.allowed, hotels: (data as { hotels?: unknown }).hotels });
  }

  // ---------------------------------------------------------------- Tax Invoice Reference (Standard or Manual)
  if (action === "set_invoice_format") {
    const code = str("property_code").toUpperCase();
    const mode = str("mode");
    const prefix = typeof body.prefix === "string" ? body.prefix : "";
    const start = Number(body.start);
    const minDigits = Number(body.min_digits);
    if (!CODE.test(code) || (mode !== "standard" && mode !== "manual")) return respond({ error: "invalid_fields" }, 400);
    if (mode === "manual" && (!/^[A-Za-z0-9_/.-]{0,20}$/.test(prefix) || !Number.isInteger(start) || start < 1 || !Number.isInteger(minDigits) || minDigits < 1 || minDigits > 12 || typeof body.unlimited !== "boolean")) {
      return respond({ error: "invalid_fields" }, 400);
    }
    const { data: hotel } = await admin.from("maha_properties").select("id").eq("property_code", code).maybeSingle();
    if (!hotel) return respond({ error: "property_not_found" }, 404);
    const { data, error } = await admin.rpc("maha_set_invoice_format", {
      p_owner: ownerId, p_property: hotel.id as string, p_mode: mode,
      p_prefix: mode === "manual" ? prefix : null, p_start: mode === "manual" ? start : null,
      p_min_digits: mode === "manual" ? minDigits : null, p_unlimited: mode === "manual" ? body.unlimited === true : null,
    });
    if (error || !data) {
      const m = String(error?.message ?? "");
      if (m.includes("start-too-low")) return respond({ error: "start_too_low" }, 409);
      if (m.includes("invalid-format")) return respond({ error: "invalid_fields" }, 400);
      if (error?.code === "42501") return respond({ error: "forbidden" }, 403);
      return respond({ error: "invoice_format_failed" }, 502);
    }
    return respond({ ok: true, invoice_mode: mode });
  }

  // ---------------------------------------------------------------- Admin team (Master only, checked above)
  if (action === "invite_admin" || action === "admin_hotels" || action === "admin_set_active" || action === "resend_admin_invite" || action === "remove_admin" || action === "admin_reset_mfa") {
    const codes = Array.isArray(body.hotels) ? (body.hotels as unknown[]).map((x) => String(x).toUpperCase()).filter((x) => CODE.test(x)).slice(0, 500) : [];
    const allHotels = body.all_hotels !== false;
    if (action === "invite_admin") {
      const nm = str("name");
      if (!USERNAME.test(username) || !EMAIL.test(email) || email.length > 254 || nm.length > 80) return respond({ error: "invalid_fields" }, 400);
      if (await usernameTaken(username)) return respond({ error: "username_taken" }, 409);
      const result = await createAccountThen(async (userId) => {
        const r = await admin.rpc("maha_provision_admin", {
          p_master: ownerId, p_user: userId, p_username: username, p_email: email, p_name: nm, p_all: allHotels, p_codes: codes,
        });
        return { data: r.error ? null : true, error: r.error };
      });
      if (!result.ok) return result.response;
      return respond({ ok: true, username, invitation_sent: await sendSetPasswordEmail(email, "console", result.userId), invitation_error: mailError || undefined }, 201);
    }
    if (!USERNAME.test(username)) return respond({ error: "invalid_fields" }, 400);
    const { data: ident } = await admin.from("maha_login_identities").select("user_id,recovery_email").eq("username_normalized", username.toLowerCase()).maybeSingle();
    const { data: row } = ident ? await admin.from("maha_platform_admins").select("user_id,is_master").eq("user_id", (ident as { user_id: string }).user_id).maybeSingle() : { data: null };
    if (!ident || !row) return respond({ error: "admin_not_found" }, 404);
    if ((row as { is_master: boolean }).is_master) return respond({ error: "master_protected" }, 403);
    const uid = (ident as { user_id: string }).user_id;
    if (action === "admin_hotels") {
      const { error } = await admin.rpc("maha_admin_apply_hotels", { p_master: ownerId, p_user: uid, p_all: allHotels, p_codes: codes, p_active: true });
      if (error) return respond({ error: "provisioning_failed" }, 400);
      return respond({ ok: true });
    }
    if (action === "admin_set_active") {
      if (typeof body.active !== "boolean") return respond({ error: "invalid_fields" }, 400);
      const active = body.active as boolean;
      const { error } = await admin.rpc("maha_admin_set_active", { p_master: ownerId, p_user: uid, p_active: active });
      if (error) return respond({ error: "provisioning_failed" }, 400);
      const { error: banError } = await admin.auth.admin.updateUserById(uid, { ban_duration: active ? "none" : "876000h" });
      if (banError) return respond({ error: "ban_update_failed", database_updated: true }, 502);
      return respond({ ok: true, active });
    }
    if (action === "resend_admin_invite") {
      const sent = await sendSetPasswordEmail((ident as { recovery_email: string }).recovery_email, "console", (ident as { user_id: string }).user_id);
      return respond({ ok: true, invitation_sent: sent, invitation_error: mailError || undefined });
    }
    if (action === "admin_reset_mfa") {
      const { error } = await admin.rpc("maha_admin_reset_mfa", { p_user: uid });
      if (error) return respond({ error: "provisioning_failed" }, 400);
      return respond({ ok: true });
    }
    // remove_admin
    const { error } = await admin.rpc("maha_admin_remove", { p_master: ownerId, p_user: uid });
    if (error) return respond({ error: "provisioning_failed" }, 400);
    const { error: delError } = await admin.auth.admin.deleteUser(uid);
    return respond({ ok: true, sign_in_removed: !delError });
  }

  // ---------------------------------------------------------------- company Sales team
  // Staff Credit (the CRM counts the KPI, the credit and the dashboard from it) is kept in step with the team: one record per person, found by name.
  const staffKey = (s: unknown) => String(s ?? "").trim().toLowerCase();
  const staffRecords = async () => {
    const { data } = await admin.from("maha_sales_records").select("id,data,deleted").eq("kind", "staffcr");
    return (data ?? []) as { id: string; data: Record<string, unknown>; deleted: boolean }[];
  };
  const syncStaffCredit = async (name: string, patch: Record<string, unknown>) => {
    const now = new Date().toISOString(), all = await staffRecords(), hit = all.find((r) => !r.deleted && staffKey(r.data?.name) === staffKey(name));
    if (hit) {
      const { error } = await admin.from("maha_sales_records").update({ data: { ...hit.data, ...patch, updated: now } }).eq("id", hit.id);
      return !error;
    }
    if (patch.status === "Inactive") return true;   // nothing to switch off
    const id = "staffcr_" + staffKey(name).replace(/[^a-z0-9]+/g, "_").slice(0, 60);
    const { error } = await admin.from("maha_sales_records").upsert({ id, kind: "staffcr", deleted: false, data: { id, kind: "staffcr", name, status: "Active", created: now, updated: now, ...patch } });
    return !error;
  };
  if (action === "crm_add_member" || action === "crm_set_active" || action === "crm_reset_password" || action === "crm_list") {
    if (action === "crm_list") {
      const { data: rows, error } = await admin.from("maha_crm_members").select("user_id,name,active,created_at").order("created_at");
      if (error) return respond({ error: "provisioning_failed" }, 400);
      const ids = (rows ?? []).map((r) => r.user_id as string);
      const { data: idents } = ids.length
        ? await admin.from("maha_login_identities").select("user_id,username,recovery_email").in("user_id", ids)
        : { data: [] as { user_id: string; username: string; recovery_email: string }[] };
      const byId = new Map((idents ?? []).map((i) => [i.user_id, i]));
      const credit = await staffRecords();
      return respond({
        ok: true,
        members: (rows ?? []).map((r) => ({
          username: byId.get(r.user_id as string)?.username ?? "", email: byId.get(r.user_id as string)?.recovery_email ?? "",
          name: r.name, active: r.active, added: r.created_at,
          dept: (credit.find((c) => !c.deleted && staffKey(c.data?.name) === staffKey(r.name))?.data?.dept as string) ?? "", pct: (credit.find((c) => !c.deleted && staffKey(c.data?.name) === staffKey(r.name))?.data?.pct as number | string | undefined) ?? "",
        })),
      });
    }
    if (!USERNAME.test(username)) return respond({ error: "invalid_fields" }, 400);
    if (action === "crm_add_member") {
      const name = str("name");
      if (!EMAIL.test(email) || email.length > 254 || name.length < 1 || name.length > 80) return respond({ error: "invalid_fields" }, 400);
      const dept = str("dept") || "Sales", pct = typeof body.pct === "number" ? (body.pct as number) : Number.NaN;
      if (!(dept === "Sales" || dept === "Technician") || !Number.isFinite(pct) || pct < 0 || pct > 100) return respond({ error: "invalid_fields" }, 400);
      if (await usernameTaken(username)) return respond({ error: "username_taken" }, 409);
      const { user: createdUser, error: createError, alias } = await createAuthUser(email, username);
      if (createError || !createdUser) return respond({ error: "account_create_failed" }, 400);
      const uid = createdUser.id;
      const { error: identError } = await admin.from("maha_login_identities").insert({ user_id: uid, username, recovery_email: email, ...(alias ? { auth_email: alias } : {}) });
      const { error: memberError } = identError ? { error: identError } : await admin.from("maha_crm_members").insert({ user_id: uid, name, active: true, created_by: ownerId });
      if (identError || memberError) {
        await admin.auth.admin.deleteUser(uid);   // nothing is left half-made
        return respond({ error: (identError ?? memberError)?.code === "23505" ? "username_taken" : "provisioning_failed" }, (identError ?? memberError)?.code === "23505" ? 409 : 400);
      }
      const credited = await syncStaffCredit(name, { dept, pct, status: "Active" });
      return respond({ ok: true, username, staff_credit: credited, invitation_sent: await sendSetPasswordEmail(email, "crm", uid), invitation_error: mailError || undefined }, 201);
    }
    const { data: ident } = await admin.from("maha_login_identities").select("user_id,recovery_email")
      .eq("username_normalized", username.toLowerCase()).maybeSingle();
    const { data: mem } = ident ? await admin.from("maha_crm_members").select("user_id").eq("user_id", (ident as { user_id: string }).user_id).maybeSingle() : { data: null };
    if (!ident || !mem) return respond({ error: "member_not_found" }, 404);
    const uid = (ident as { user_id: string }).user_id;
    if (action === "crm_reset_password") {
      const sent = await sendSetPasswordEmail((ident as { recovery_email: string }).recovery_email, "crm", (ident as { user_id: string }).user_id);
      return respond({ ok: true, invitation_sent: sent, invitation_error: mailError || undefined });
    }
    if (typeof body.active !== "boolean") return respond({ error: "invalid_fields" }, 400);
    const active = body.active as boolean;
    const { error: upError } = await admin.from("maha_crm_members").update({ active }).eq("user_id", uid);
    if (upError) return respond({ error: "provisioning_failed" }, 400);
    { const { data: m } = await admin.from("maha_crm_members").select("name").eq("user_id", uid).maybeSingle(); if (m?.name) await syncStaffCredit(String(m.name), { status: active ? "Active" : "Inactive" }); }
    const { error: banError } = await admin.auth.admin.updateUserById(uid, { ban_duration: active ? "none" : "876000h" });
    if (banError) return respond({ error: "ban_update_failed", database_updated: true }, 502);
    return respond({ ok: true, active });
  }

  return respond({ error: "unsupported_action" }, 400);
};

Deno.serve(async (req) => withOrigin(req, await handle(req)));
