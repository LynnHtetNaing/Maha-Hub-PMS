/* The hotel main email on the server, logins without a personal email (managed), Set password / Generate in the Console, the reset alerts.
     node tests/sync/managed-accounts-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const rd = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const mig = rd('supabase/migrations/20261215150000_managed_accounts_and_alerts.sql');
const prov = rd('supabase/functions/platform-admin-provision/index.ts');
const ua = rd('supabase/functions/username-auth/index.ts');
const hook = rd('supabase/functions/auth-email-hook/index.ts');
const render = rd('supabase/functions/auth-email-hook/render.mjs');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };

T('the hotel profile email is saved on the server by the hotel owner / manager or the provider only', /maha_property_main_email_set/.test(mig) && /m\.role in \('property_admin', 'manager'\)/.test(mig) && /maha_is_platform_admin\(\)/.test(mig) && /grant execute on function public\.maha_property_main_email_set\(text, text\) to authenticated/.test(mig));
T('the page sends it when the hotel profile is saved, and before the Console makes a login or sets a password', src.includes("idleMin:Math.max(0,+$('#p_idle',box).value||0)});pushHotelEmail(H);") && src.includes('await pushHotelEmail(H);const d=await ProvAdmin.call({action:\'set_password\'') && src.includes('pushHotelEmail(hh).then(()=>ProvAdmin.call({action:\'add_staff\''));
T('the server-only functions are closed to the public', /revoke all on function public\.maha_hotel_mail_of_code\(text\), public\.maha_managed_info\(uuid\), public\.maha_reset_alert_info\(uuid\) from public, anon, authenticated/.test(mig));
T('a login without an email needs the hotel email first, signs in by a private address, and its code goes to the hotel email', prov.includes('hotel_email_missing') && prov.includes('accounts.maha-hub.invalid') && prov.includes('p_email: hotelMail') && prov.includes('managed: true'));
T('Set password works only on managed logins, follows the password rule, ends other sessions, never logs the password', prov.includes('not_managed') && prov.includes('passwordOk(given, username)') && prov.includes('maha_reset_done') && prov.includes('"password_set_by_admin"') && !/audit\([^)]*password:/.test(prov));
T('the person must choose their own password at the first sign-in', prov.includes('must_change_password: true') && src.includes('forceNewPassword(r.tokens,un)') && src.includes('must_change_password:false'));
T('Console: Set password (with Generate) in the staff menu, and a "no email" option when adding staff; the password is shown once', src.includes('data-sp=') && src.includes('id="spG"') && src.includes('id="auNo"') && src.includes('function showPasswordOnce('));
T('forgot password never sends mail for a managed login (the owner or Maha Hub sets a new password)', /if \(identity\.managed\)/.test(ua) && src.includes('Ask your owner or Maha Hub support to set a new password.'));
T('alert: after the 3rd request of a day, once a day, to the owners and the hotel email; for an owner the provider is told', /cardinality\(s\.requests\) < 3 or s\.alerted_on = current_date/.test(mig) && ua.includes('maha_reset_alert_info') && ua.includes('a.is_owner') && ua.includes('support@maha-hub.com'));
T('the sign-in code of a managed login names the user and the hotel', hook.includes('maha_managed_info') && render.includes('Sign-in code for user') && render.includes('Give it to them only if you are expecting them to sign in.'));
(async () => {
  const { build } = await import('file:///' + process.cwd().replace(/\\/g, '/') + '/supabase/functions/auth-email-hook/render.mjs');
  const p = { user: { email: 'hotel@x.com' }, email_data: { email_action_type: 'magiclink', token: '654321', redirect_to: 'https://pms.maha-hub.com/' } };
  const m = build(p, 'https://x.supabase.co', { managed: { username: 'user1', hotel: 'Villa Mahar' } }), n = build(p, 'https://x.supabase.co');
  T('the managed code email says "Sign-in code for user1 at Villa Mahar" with the code; the normal one is unchanged', /user1/.test(m.subject) && /Villa Mahar/.test(m.subject) && m.html.includes('654321') && /Your .* sign-in code/.test(n.subject));
  process.exit(fails ? 1 : 0);
})();
