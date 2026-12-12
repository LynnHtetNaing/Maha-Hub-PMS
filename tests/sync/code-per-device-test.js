/* The emailed code is asked on every new device, not once per person.
     node tests/sync/code-per-device-test.js */
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', '..', 'supabase', 'migrations');
const files = fs.readdirSync(dir).filter(f => /maha_device_trusted|code_per_device|code_once|email_code/.test(f) || fs.readFileSync(path.join(dir, f), 'utf8').includes('function public.maha_device_trusted')).sort();
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const last = files[files.length - 1] || '';
const sql = last ? fs.readFileSync(path.join(dir, last), 'utf8') : '';
T('the newest migration that defines the device check is the per-device one', /code_per_device/.test(last));
T('a device is trusted only for its own hash', /d\.user_id = p_user and d\.device_hash = p_device_hash/.test(sql));
T('a device is remembered only when the person ticked Remember', /if coalesce\(p_remember, false\) then/.test(sql));
T('the functions stay closed to the public', /revoke all on function public\.maha_device_trusted/.test(sql) && /to service_role/.test(sql));
process.exit(fails ? 1 : 0);
