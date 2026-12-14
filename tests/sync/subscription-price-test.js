/* The subscription price and the payment window are for the owner, the managers and anyone it was given to; other staff only get the notice.
     node tests/sync/subscription-price-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('a new permission "subpay" exists and is in the Staff & permissions list', src.includes("PERMS.push(['subpay','See the subscription price and pay it']);") && src.includes("['Subscription',['subpay']]"));
T('can(subpay): provider, owner, protected user, Manager role, or given in the list', src.includes("(p==='subpay'&&!!(u.owner||u.protected||u.role==='Manager'))"));
T('the Manager preset includes it (every permission except user logs)', src.includes("Manager:PERMS.map(p=>p[0]).filter(p=>p!=='userlogs')"));
T('without it the notice has no price and no payment (no payment pane is started)', src.includes('const ended=/expired/i.test(c.title),nm=(h&&h.set&&h.set.name)||c.code,view=!subCanPay();') && src.includes("function pmsSubWire(c,on){if(!on||!subCanPay())return;") && src.includes("view?'<p class=\"sub-ps\">The price and the payment are shown to the owner and the managers of this hotel only.</p>'"));
process.exit(fails ? 1 : 0);
