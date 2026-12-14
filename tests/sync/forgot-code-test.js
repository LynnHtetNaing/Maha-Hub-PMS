/* Forgot password with a 6-digit code typed on the sign-in page.
     node tests/sync/forgot-code-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const mig = fs.readFileSync('supabase/migrations/20261215140000_password_reset_code.sql', 'utf8');
const fn = fs.readFileSync('supabase/functions/username-auth/index.ts', 'utf8').replace(/\r\n/g, '\n');
const hook = fs.readFileSync('supabase/functions/auth-email-hook/index.ts', 'utf8');
const render = fs.readFileSync('supabase/functions/auth-email-hook/render.mjs', 'utf8');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('the Forgot password button opens the glass code box with the username already typed (asked only when empty)', src.includes("MahaAuth.forgotFlow(($('#lgUser').value||'').trim())") && src.includes('forgotFlow(username0){') && src.includes("if(OK.test(un))ask();else stepUser('')"));
T('steps: code with six line digits and a 60 s resend, then new password twice, the password rule, Save', src.includes("action:'reset_request'") && src.includes("action:'reset_verify'") && src.includes("action:'reset_set'") && src.includes('line:true') && src.includes('Send a new code (') && src.includes('pwProblem(p1,un)') && src.includes('Your old password stays valid until you press Save.'));
T('after Save the sign-in page gets the username back and a short note', src.includes("toast('Password changed. Sign in with your new password.')"));
T('server: always the same answer to a request (never says if the username exists or a limit was hit)', /if \(lookupError \|\| !identity\?\.recovery_email\) return json\(\{ ok: true \}\);/.test(fn) && /logEvent\("password_reset_code_refused"/.test(fn));
T('server: a right code gives only a one-time ticket (the session it created is closed at once); the password is saved only with the ticket and the rule', fn.includes('admin.auth.admin.signOut(vv.session.access_token, "local")') && fn.includes('maha_reset_ticket_use') && fn.includes('updateUserById(identity.user_id, { password: np })') && fn.includes('password_weak'));
T('after a reset: the other sessions of the person end, a 10-minute rest begins', /delete from auth\.sessions where user_id = p_user/.test(mig) && /last_reset_at = now\(\)/.test(mig) && /last_reset_at > v_now - interval '10 minutes'/.test(mig));
T('limits: 60 s between requests, 3 per hour, 5 per day, 5 tries, code lasts 10 minutes', /interval '60 seconds'/.test(mig) && /v_hour >= 3 or cardinality\(v_recent\) >= 5/.test(mig) && /s\.fails >= 5/.test(mig) && /v_last < now\(\) - interval '10 minutes'/.test(mig));
T('only the server can use the tables and functions', /revoke all on public\.maha_reset_state from public, anon, authenticated/.test(mig) && /to service_role/.test(mig) && !/to authenticated;/.test(mig));
T('the old admin set-password LINK is untouched: only a reset asked on the sign-in page becomes a code email', hook.includes('maha_reset_code_mode') && render.includes('opts.resetCode && d.token'));
(async () => {
  const { build } = await import('file:///' + process.cwd().replace(/\\/g, '/') + '/supabase/functions/auth-email-hook/render.mjs');
  const p = { user: { email: 'a@b.c', user_metadata: { maha_username: 'nok' } }, email_data: { email_action_type: 'recovery', token: '123456', token_hash: 'h', redirect_to: 'https://pms.maha-hub.com/' } };
  const code = build(p, 'https://x.supabase.co', { resetCode: true }), link = build(p, 'https://x.supabase.co');
  T('the code email speaks to the person ("You asked"), names the username, never says "Someone", and says the password has not changed', code.html.includes('You asked to reset the password') && code.html.includes('nok') && !/someone/i.test(code.html + code.text) && code.html.includes('Your current password has not changed') && code.html.includes('123456'));
  T('without the code flag the recovery email is still the link', !link.html.includes('123456') && /Set your/.test(link.subject));
  process.exit(fails ? 1 : 0);
})();
