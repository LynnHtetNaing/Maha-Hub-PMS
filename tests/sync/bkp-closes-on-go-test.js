/* Opening a screen (e.g. Open folio inside the Booking details pop-up) must close that pop-up at the same time */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.resolve(process.argv[2] || 'ecosystem/index.html'), 'utf8');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++ };
const g = src.indexOf('function go(v,arg){');
T('go() closes the Booking details pop-up first', g > 0 && /closeBkp\(true\)/.test(src.slice(g, g + 200)));
T('the pop-up opener still starts from a clean state', /function hsResDetail\(B\)\{[^]{0,200}closeBkp\(true\)/.test(src) || /closeBkp\(true\);\n/.test(src));
process.exit(fails ? 1 : 0);
