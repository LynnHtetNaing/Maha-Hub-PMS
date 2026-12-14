/* The subscription warning shows to every user; the price and the payment window only to the owner and the managers (a system rule, no staff permission).
     node tests/sync/subscription-price-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('no staff permission for it (it is a rule, not a setting per person)', !src.includes("'subpay'") && !src.includes("['Subscription',["));
T('a system rule exists, on by default, shown in System rules', src.includes("subPriceManagersOnly:true,") && src.includes("{k:'subPriceManagersOnly',title:'Subscription price: owner and managers only'"));
T('rule on: only provider, owner, protected user and Manager role; rule off: everybody', src.includes("if(!ruleOn(H,'subPriceManagersOnly'))return true;return !!(u.owner||u.protected||u.role==='Manager')"));
T('without it the notice has no price and no payment (no payment pane is started)', src.includes('view=!subCanPay();') && src.includes("function pmsSubWire(c,on){if(!on||!subCanPay())return;") && src.includes("The price and the payment are shown to the owner and the managers of this hotel only."));
process.exit(fails ? 1 : 0);
