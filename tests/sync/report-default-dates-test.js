/* The date each report opens with: accounting reports and F&B/cashier variance open on the latest closed day (the night shift submits yesterday),
   monthly filings and trends open on the month so far, forward-looking reports open from the business date.
     node tests/sync/report-default-dates-test.js ecosystem/index.html */
const path = require('path'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var __h=emptyHotel('T1','Test Hotel');__h.code='T1';shapeHotel(__h);__h.set.bd='2026-12-18';__h.set.lockedThrough='2026-12-17';if(!DB)DB=seedDB();DB.hotels={T1:__h};H=__h;
    var r=c=>{var d=REPORTS.find(x=>x.code===c);return d?defaultRange(d):null};
    var out={};['AC_01','AC_02','AC_03','AC_09','AC_10','AC_13','AC_15','AC_18','AC_19','FO_09','FB_04','AC_04','AC_16','AC_14','AC_17','AC_05','AC_12','AC_07','AC_08','ST_01','ST_02','ST_03','ST_04','AN_02','RV_01','RV_02','AN_01','AN_03','RS_05','RS_08'].forEach(c=>out[c]=r(c));
    var missing=Object.keys(RP_DEFAULT).filter(c=>!REPORTS.find(x=>x.code===c));
    var fo=r('FO_21'),pastOne=REPORTS.find(x=>x.mode==='pastOne'),pastR=pastOne&&defaultRange(pastOne);
    __h.set.lockedThrough=null;var nolock=r('AC_01');
    return JSON.stringify({out,missing,fo,pastR,nolock})})()`));
  const eq = (c, f, t) => o.out[c] && o.out[c].from === f && o.out[c].to === t;
  const closed = ['AC_01', 'AC_02', 'AC_03', 'AC_09', 'AC_10', 'AC_13', 'AC_15', 'AC_18', 'AC_19', 'FO_09', 'FB_04'];
  T('accounting daily reports, cash variance and F&B open on the latest closed day (17/12)', closed.every(c => eq(c, '2026-12-17', '2026-12-17')));
  const mtd = ['AC_04', 'AC_16', 'AC_14', 'AC_17', 'AC_05', 'AC_12', 'AC_07', 'AC_08', 'ST_01', 'ST_02', 'ST_03', 'ST_04', 'AN_02', 'RV_01', 'RV_02'];
  T('monthly filings, ledgers, statistics and revenue open on the month so far (01/12 to 17/12)', mtd.every(c => eq(c, '2026-12-01', '2026-12-17')));
  T('Business on Book and Potential Revenue open from today for 30 days', eq('AN_01', '2026-12-18', '2027-01-16') && eq('AN_03', '2026-12-18', '2027-01-16'));
  T('Reservation Forecast and Booking Report open from today for 14 days', eq('RS_05', '2026-12-18', '2027-12-31'.replace('2027-12-31', '2026-12-31')) && eq('RS_08', '2026-12-18', '2026-12-31'));
  T('every code in the table is a real report', o.missing.length === 0, o.missing.join(','));
  T('reports not in the table keep their old default (an arrivals list opens on today; a past-day report on the closed day)', o.fo.from === '2026-12-18' && o.pastR.from === '2026-12-17');
  T('a hotel with no closed day yet does not break (opens on the day before the business date)', o.nolock.from === '2026-12-17');
  process.exit(fails ? 1 : 0);
})();
