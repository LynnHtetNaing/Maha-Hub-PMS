/* After a reload (or sign in) the first screen has no Back button; Back appears only after opening another screen from it.
   node tests/sync/no-back-after-reload-test.js ecosystem/index.html */
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
const src = fs.readFileSync(path.resolve(process.argv[2] || 'ecosystem/index.html'), 'utf8');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  T('the three start-up places open the first screen with a fresh trail', (src.match(/goFresh\(/g) || []).length >= 4 && !/routeStart\([^;]*\);go\(r\.v/.test(src));
  T('the Reservation page and My profile show Back only when there is a page to go back to', src.includes("true,!navBackInfo()?'':`<button class=\"btn ghost sm pgback\" data-go=\"${resBack}\"") && src.includes("${PREV?`<button class=\"btn ghost\" id=\"mpBack\">"));
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-18';
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;DB.session={sys:true,hotel:'T1',userId:'sys-auto',at:Date.now()};need=function(){return true};render=function(){};
    VIEW='fo.status';go('fo.arrivals');var before=!!navBackInfo();   /* normal use: Back is there */
    goFresh('fo.departures');var after=!!navBackInfo();             /* reload: no Back */
    go('fo.arrivals');var again=!!navBackInfo();                     /* opening another screen: Back again */
    return JSON.stringify({before:before,after:after,again:again,stack:NAVSTACK.length})})()`));
  T('Back exists in normal use, is gone on the first screen after reload, and returns once another screen is opened', o.before && !o.after && o.again, JSON.stringify(o));
  process.exit(fails ? 1 : 0);
})();
