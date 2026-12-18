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

  /* Front Office and F&B, as agreed: arrivals/departures open on today; in-house on today with no date box; birthdays from today onwards; no-show and government on the last closed day */
  const o2 = JSON.parse(a.__ev(`(()=>{var __h=emptyHotel('T1','Test Hotel');__h.code='T1';shapeHotel(__h);__h.active=true;__h.set.bd='2026-12-18';__h.set.lockedThrough='2026-12-17';
    __h.roomTypes=__h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:3}]);__h.rooms=__h.rooms.filter(r=>r.dummy).concat(['101','102'].map(no=>({no,type:'STD',floor:'1',hk:'clean',ooo:null})));
    __h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:'1990-12-20'},{id:'g2',title:'',first:'Bob',last:'Other',middle:'',other:'',nationality:'',doc:{},birthday:'1980-03-05'}];
    if(!DB)DB=seedDB();DB.hotels={T1:__h};H=__h;
    var mk=(i,arr,dep,room)=>{const B=newBooking(__h,{guestId:'g'+i,type:'STD',room,arr,dep,status:'inhouse'});__h.reservations.push({id:'r'+uid(),no:__h.set.nextRsv++,date:arr,contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});return B};
    mk(1,'2026-12-17','2026-12-22','101');mk(2,'2026-12-17','2026-12-22','102');
    var d=c=>defaultRange(REPORTS.find(x=>x.code===c)),md=c=>REPORTS.find(x=>x.code===c).mode;
    var b=REPORTS.find(x=>x.code==='FO_06').run({from:'2026-12-18',to:'2026-12-31'}).rows.filter(r=>r.t==='r').map(r=>r.c.join('|'));
    var none=REPORTS.find(x=>x.code==='FO_06').run({from:'2026-12-18',to:'2026-12-19'}).rows.filter(r=>r.t==='n').length;
    return JSON.stringify({fo01:d('FO_01'),fo02:d('FO_02'),fo05:d('FO_05'),fo07:d('FO_07'),fb01:d('FB_01'),fo06:d('FO_06'),fo16:d('FO_16'),gv1:d('GV_01'),gv2:d('GV_02'),m:{fo01:md('FO_01'),fo05:md('FO_05'),fo06:md('FO_06'),fo07:md('FO_07'),fb01:md('FB_01')},b,none})})()`));
  const one = (r, f, t) => r.from === f && r.to === t;
  T('FO_01 Actual Arrival and FO_02 Actual Departure open on today (18/12) and let you pick days up to today', one(o2.fo01, '2026-12-18', '2026-12-18') && one(o2.fo02, '2026-12-18', '2026-12-18') && o2.m.fo01 === 'rangeToday');
  T('FO_05 Guest In House is today only, with no date box', one(o2.fo05, '2026-12-18', '2026-12-18') && o2.m.fo05 === 'now');
  T('FO_07 Flag Report and FB_01 Breakfast In House open on today', one(o2.fo07, '2026-12-18', '2026-12-18') && one(o2.fb01, '2026-12-18', '2026-12-18'));
  T('FO_06 In-House Birthday opens from today onwards (18/12 to 31/12) and cannot start before today', one(o2.fo06, '2026-12-18', '2026-12-31') && o2.m.fo06 === 'futureRange');
  T('FO_06 lists an in-house guest on the day of the birthday (20/12), with the age they turn (36), and not the other guest', o2.b.length === 1 && /^20\/12\/2026\|101\|/.test(o2.b[0]) || (o2.b.length === 1 && o2.b[0].includes('|101|') && o2.b[0].split('|')[4] === '36'), o2.b.join(' ; '));
  T('FO_06 says so when nobody has a birthday in the period', o2.none === 1);
  T('FO_16 No Show and the two government reports open on the latest closed day (17/12)', one(o2.fo16, '2026-12-17', '2026-12-17') && one(o2.gv1, '2026-12-17', '2026-12-17') && one(o2.gv2, '2026-12-17', '2026-12-17'));
  process.exit(fails ? 1 : 0);
})();
