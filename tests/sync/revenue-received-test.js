/* Daily Income and Manager Report: revenue stays "as posted"; a separate block shows the money actually paid
   (payments on folios + reservation deposits). node tests/sync/revenue-received-test.js ecosystem/index.html */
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
    var B=newBooking(h,{guestId:'g1',type:'STD',room:'101',arr:'2026-12-20',dep:'2026-12-22',status:'confirmed'});
    h.reservations.push({id:'r1',no:1,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});
    var ctx={bd:'2026-12-18',shift:null,user:'t',folio:1};
    postPayment(h,B,'900',1000,Object.assign({},ctx,{deposit:true,adv:true}));
    postPayment(h,B,'900',500,Object.assign({},ctx));
    postPayment(h,B,'904',200,Object.assign({},ctx));
    var r=recvIn('2026-12-18','2026-12-18');
    var o1=REPORTS.find(x=>x.code==='MG_01').run({from:'2026-12-18',to:'2026-12-18'});var mg=o1.rows.filter(x=>x.t!=='h').map(x=>x.c&&x.c[0]);var cols=o1.cols.map(c=>c.h);var tot=o1.rows.find(x=>x.c&&x.c[0].indexOf('Total (')===0).c;var dep=o1.rows.find(x=>x.c&&x.c[0]==='of which Reservation Deposits').c;
    var B2=h.reservations[0].bookings[0];postPayment(h,B2,'930',700,Object.assign({},ctx));var r2x=recvIn('2026-12-18','2026-12-18');
    var mg2=REPORTS.find(x=>x.code==='MG_02').run({from:'2026-12-18',to:'2026-12-18'}).rows.map(x=>x.c&&x.c[0]||x.text);
    var rev=REPORTS.find(x=>x.code==='MG_01').run({from:'2026-12-18',to:'2026-12-18'}).rows.find(x=>x.c&&x.c[0]==='Total Revenue Posted').c[1];
    return JSON.stringify({r,mg,mg2,rev,cols,tot,dep,r2x})})()`));
  T('deposit 1000 is counted on the day it was posted, folio payment 500 separately, refund 200 comes off', o.r.dep === 1000 && o.r.fol === 300 && o.r.all === 1300, JSON.stringify(o.r));
  T('Daily Income Report has Posted and Received side by side', ['Today Posted', 'Today Received', 'MTD Posted', 'MTD Received', 'YTD Posted', 'YTD Received'].every(x => o.cols.includes(x)), o.cols.join(','));
  T('Daily Income: deposit shown in the Received column of Today (1,000.00), total row has Posted | Received', o.dep[2] === '1,000.00' && o.tot[2] === '1,300.00', JSON.stringify(o.dep) + JSON.stringify(o.tot));
  T('a bill moved to a city ledger is NOT counted as received', o.r2x.all === 1300, JSON.stringify(o.r2x));
  T('Manager Report has the new block', ['Revenue received (money actually paid)', 'Total revenue received', 'Not yet paid (posted - received)'].every(x => o.mg2.includes(x)));
  T('posted revenue is untouched by payments (still 0.00 with no charges posted)', /^0\.00$|^0$/.test(String(o.rev).replace(/,/g, '')), o.rev);
  process.exit(fails ? 1 : 0);
})();
