/* A login that exists in the cloud but has no staff record in the hotel file is put back; Add staff says when the hotel copy is not saved.
     node tests/sync/staff-repair-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const fn = (src.match(/function staffRepairMissing\(h,list\)\{[\s\S]*?\n {2}if\(n\)saveDB\(\);return n\}/) || [])[0];
T('the repair function exists', !!fn);
if (fn) {
  let saved = 0, logged = [];
  const run = new Function('mkUser', 'uid', 'randomSecret', 'provLog', 'saveDB', fn + '; return staffRepairMissing;')(
    (id, un, name, role) => ({ id, username: un, name, role, active: true }), () => 'x', () => 's', m => logged.push(m), () => { saved++; });
  const h = { users: [{ username: 'owner' }, { username: 'Kaung' }] };
  const n = run(h, [{ username: 'owner' }, { username: 'kaung' }, { username: 'peach' }, { username: 'Bad Name!' }]);
  T('only the missing login is put back (case ignored, bad names skipped)', n === 1 && h.users.length === 3 && h.users[2].username === 'peach');
  T('the put-back person is a normal active staff member, saved and logged', h.users[2].active === true && h.users[2].position === 'Staff' && saved === 1 && logged.length === 1);
  T('nothing to put back changes nothing and does not save', run(h, [{ username: 'peach' }]) === 0 && saved === 1);
  T('a list that did not load changes nothing', run(h, null) === 0);
}
T('the staff page puts missing logins back after reading the cloud list', src.includes('staffRepairMissing(H,list)'));
T('both Add staff windows (and the no-email path) say when the hotel copy is not saved yet', (src.match(/staffSavedToCloud\(h+\)\.then/g) || []).length === 3 && src.includes('the hotel copy is not saved to the cloud yet'));
process.exit(fails ? 1 : 0);
