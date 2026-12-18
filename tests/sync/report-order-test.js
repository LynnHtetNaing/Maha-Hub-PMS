/* Report lines sit in date order: a line posted late for an earlier business date must not jump to the end */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.resolve(process.argv[2] || 'ecosystem/index.html'), 'utf8');
let fails = 0; const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++ };
const m = src.match(/^function dayTime[^\n]*/m);
T('dayTime helper exists', !!m);
const dayTime = eval('(' + m[0].replace(/\/\*.*$/, '').replace(/^function dayTime/, 'function') + ')');
const L = [{ bd: '2026-12-18', time: 100 }, { bd: '2026-12-10', time: 900 }, { bd: '2026-12-10', time: 50 }, { bd: '2026-12-11', time: 10 }];
const o = L.slice().sort(dayTime).map(x => x.bd + '/' + x.time).join(' ');
T('late-posted old date sorts by its own date, then time: ' + o, o === '2026-12-10/50 2026-12-10/900 2026-12-11/10 2026-12-18/100');
const reg = src.slice(src.indexOf('function psPayCmp('), src.indexOf('const RP_DEFAULT'));
T('no report sort still uses time alone', !/(a|la|a\.l)\.time-(b|lb|b\.l)\.time/.test(reg.replace(/function dayTime[^\n]*/, '')));
process.exit(fails ? 1 : 0);
