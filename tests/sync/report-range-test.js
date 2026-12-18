/* F&B Posting Journal, Outlet and Daily Market Segment now take a From and To; the one-date reports say "As of".
   node tests/sync/report-range-test.js ecosystem/index.html */
const path = require('path'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-18';h.set.lockedThrough='2026-12-17';
    h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:''}];
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:3}]);h.rooms=h.rooms.filter(r=>r.dummy).concat([{no:'101',type:'STD',floor:'1',hk:'clean',ooo:null}]);
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;
    var B=newBooking(h,{guestId:'g1',type:'STD',room:'101',arr:'2026-12-10',dep:'2026-12-20',status:'inhouse'});
    h.reservations.push({id:'r1',no:1,date:'2026-12-01',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});
    var fb=TCODES.find(c=>c.dept==='F&B'&&c.type==='c');
    ['2026-12-12','2026-12-14','2026-12-16'].forEach((d,i)=>addLine(h,B,{code:fb.code,desc:'Dinner',ref:'x',amt:100*(i+1),kind:'post',bd:d,folio:1,user:'t',shiftName:'Day'}));
    var run=(c,f,t)=>REPORTS.find(x=>x.code===c).run({from:f,to:t});
    var j=run('FB_02','2026-12-12','2026-12-14'),j1=run('FB_02','2026-12-16','2026-12-16');
    var d=c=>defaultRange(REPORTS.find(x=>x.code===c));
    return JSON.stringify({jc:j.cols.map(c=>c.h),jr:j.rows.filter(r=>r.t==='r').map(r=>r.c[0]+'|'+r.c[7]),jg:j.rows.find(r=>r.t==='g').c[7],j1:j1.rows.find(r=>r.t==='g').c[7],
      md:['FB_02','FB_03','MG_06'].map(c=>REPORTS.find(x=>x.code===c).mode),df:d('FB_02'),ms:run('MG_06','2026-12-12','2026-12-16').cols.map(c=>c.h),ol:run('FB_03','2026-12-12','2026-12-16').cols.map(c=>c.h)})})()`));
  T('F&B Posting Journal, Outlet and Market Segment are date-range reports', o.md.every(m => m === 'range'), o.md.join(','));
  T('F&B Journal lists every F&B posting in the range with its date, in date order', o.jr.length === 2 && o.jr[0].startsWith('12/12/2026') && o.jr[1].startsWith('14/12/2026'), o.jr.join(' ; '));
  T('F&B Journal grand total adds up only the range (100 + 200 = 300; the 16/12 day alone = 300)', /^300\.00$/.test(o.jg) && /^300\.00$/.test(o.j1), o.jg + ' / ' + o.j1);
  T('they open on the latest closed day', o.df.from === '2026-12-17' && o.df.to === '2026-12-17');
  T('Outlet and Market Segment show a Selected Period column', o.ol.includes('Selected Period') && o.ms.includes('Rooms Period') && o.ms.includes('Revenue Period'));
  process.exit(fails ? 1 : 0);
})();
