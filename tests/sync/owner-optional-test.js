/* Create property: the owner username and email are optional TOGETHER (both empty = no users yet).
     node tests/sync/owner-optional-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const fn = fs.readFileSync(__dirname + '/../../supabase/functions/platform-admin-provision/index.ts', 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('the form has only Owner username and Owner email, no note', src.includes("fld('Owner username',") && src.includes("fld('Owner email',") && !src.includes('Both can be left empty and added later'));
T('both empty creates the property; only one filled is refused', src.includes('const noOwner=!u&&!p.trim();') && src.includes('Enter both the username and the '));
T('no owner: no user is added to the hotel, and the toast says no users yet', src.includes('if(!noOwner)h.users.push(mkUser(') && src.includes('no users yet. Add the first one under Staff & permissions.'));
T('the cloud call sends no username or email when empty and does not add a user', src.includes('username:o.user||undefined,email:o.email||undefined') && src.includes('if(o.user)h.users.push(mkUser('));
T('Staff & permissions says No users yet, and the activation page notes it without blocking', src.includes("'No users yet. Add the first one here.'") && src.includes('No staff yet. Add at least one under Staff &amp; permissions before the hotel starts.'));
T('server: create_hotel accepts no username and email together, only checks them when given', fn.includes('const hasOwner = !!(username || email);') && fn.includes('(hasOwner && (!USERNAME.test(username)') && fn.includes('if (!hasOwner) {') && fn.includes('no_owner: true'));
T('server: a failed property insert removes the organization it just made', fn.includes('if (madeOrg) await admin.from("maha_organizations").delete().eq("id", orgId);'));
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
