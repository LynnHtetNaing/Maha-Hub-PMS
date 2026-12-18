/* A checked-out guest's Billing / Folio has only some buttons (Print, Detail, Notices, User logs, Check back in).
   The page wires its buttons after drawing, so every button that a checked-out folio does not draw must be wired
   null-safely - one missing button used to stop all the wiring and left the page dead.
     node tests/sync/folio-out-bindings-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const a = src.indexOf('function folioPane('), b = src.indexOf("if($('#fBack',el))", a);
const body = src.slice(a, b);
const bad = body.match(/(^|[;\s])\$\('#f(View|Post|Pay|Adv|Split|Off|Lock|Move|Rate|Reg|Out|Det|Inv|Not|Log)',el\)\.onclick=/g) || [];
T('folioPane wires every optional folio button null-safely (' + bad.length + ' unsafe)', bad.length === 0);
T('the checked-out toolbar still draws Check back in', src.includes("tbF('fBack','left','Check back in (Auto)'"));
process.exit(fails ? 1 : 0);
