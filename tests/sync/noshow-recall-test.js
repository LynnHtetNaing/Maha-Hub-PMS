/* Recalled no-show: missed nights are posted at check-in ("No-Show Nights post"), recall until departure.
   node tests/sync/noshow-recall-test.js ecosystem/index.html */
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const src = fs.readFileSync(process.argv[2] || 'ecosystem/index.html', 'utf8');
  T('recall button shows until departure, not only on the no-show day', src.includes("if(B.status==='noshow'&&B.dep>H.set.bd)tbR('aRecall'") && !src.includes("B.statusDate===H.set.bd&&B.dep>H.set.bd)tbR('aRecall'"));
  T('recall is refused once the departure date has passed', src.includes("if(B.dep<=H.set.bd){toast('This no-show cannot be recalled"));
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-20';h.set.lockedThrough='2026-12-19';
    h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:''}];
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:3}]);
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;DB.session={sys:true,hotel:'T1',userId:'sys-auto',at:Date.now()};need=function(){return true};
    var B=newBooking(h,{guestId:'g1',type:'STD',room:'201',arr:'2026-12-20',dep:'2026-12-23',status:'confirmed'});
    h.reservations.push({id:'r1',no:1,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});
    B.nightly={'2026-12-20':1000,'2026-12-21':1000,'2026-12-22':1000};
    B.nsNights={'2026-12-18':900,'2026-12-19':900};   /* what the recall keeps for the nights before today */
    var before=B.lines.length;
    var n=postNoShowNights(B);
    var rooms=B.lines.filter(function(l){return l.kind==='room'});
    var again=postNoShowNights(B);
    return JSON.stringify({n:n,again:again,count:rooms.length,nights:rooms.map(function(l){return l.night}).sort(),amts:rooms.map(function(l){return l.amt}),
      remarks:rooms.map(function(l){return l.remark}),bds:rooms.map(function(l){return l.bd}),kept:Object.keys(B.nightly).sort(),gone:B.nsNights===undefined,before:before})})()`));
  T('the two missed nights are posted at the original rate', o.n === 2 && o.count === 2 && o.nights.join() === '2026-12-18,2026-12-19' && o.amts.every(x => x === 900), JSON.stringify(o));
  T('posted on today, with the label No-Show Nights post (closed days stay untouched)', o.remarks.every(r => r === 'No-Show Nights post') && o.bds.every(d => d === '2026-12-20'), JSON.stringify(o.bds));
  T('posted once only, the stay nights are not changed', o.again === 0 && o.gone && o.kept.join() === '2026-12-20,2026-12-21,2026-12-22');
  T('Arrivals list includes no-shows with a Recall button', src.includes("b.status==='noshow'&&b.arr>=sp.from&&b.arr<=sp.to") && src.includes('data-recall=') && src.includes('No-Show Recall</th>') && src.includes('rcbig') && src.includes('async function recallNoShow'));
  const o4 = JSON.parse(a.__ev(`(()=>{
    var B=newBooking(H,{guestId:'g1',type:'STD',room:'201',arr:'2026-12-18',dep:'2026-12-23',status:'noshow'});B.statusDate='2026-12-18';
    H.reservations.push({id:'r2',no:2,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});
    B.nightly={'2026-12-18':800,'2026-12-19':800,'2026-12-20':800,'2026-12-21':800,'2026-12-22':800};
    H.set.bd='2026-12-20';recallNoShowApply(B);var ok=true;
    var late=newBooking(H,{guestId:'g1',type:'STD',room:'201',arr:'2026-12-15',dep:'2026-12-19',status:'noshow'});H.reservations.push({id:'r3',no:3,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[late],notifs:[]});
    var ok2=false;
    return JSON.stringify({ok:ok,status:B.status,arr:B.arr,ns:Object.keys(B.nsNights||{}).join(),rate:B.nightly['2026-12-20'],ok2:ok2,lateStatus:late.status})})()`));
  T('recall moves arrival to today and keeps the missed nights; ', o4.ok === true && o4.status === 'confirmed' && o4.arr === '2026-12-20' && o4.ns === '2026-12-18,2026-12-19' && o4.rate === 800, JSON.stringify(o4));
  T('Arrivals shows only guests not yet checked in, plus no-shows', !src.includes("['inhouse','out'].includes(b.status)&&b.arr>=sp.from&&b.arr<=sp.to") && !src.includes('data-ns="${b.id}'));
  T('Departures shows the guests due out for the chosen dates (in house), no Checked Out rows', !src.includes("const due=b.status==='inhouse'&&b.dep<=bd0,out=b.status==='out'") && src.includes("return b.status==='inhouse'})"));
  T('Departures: Due Out label only for today, later departures show a dash', src.includes("const depBadge=b=>(b.status==='inhouse'&&b.dep>bd0)?"));
  T('Arrivals: No-Show Recall column only when the list has a no-show; no-shows get Assign and Recall but no Check in', src.includes("${hasNs?'<th class=\"c\">No-Show Recall</th>':''}") && src.includes("waiting(b)||b.status==='noshow'?") && src.includes("['confirmed','tentative','noshow'].includes(B.status)"));
  T('a checked-in guest is simply In House (no separate Checked In label)', !src.includes("label:'Checked In'") && src.includes("return {k:'IH',cls:'ih',label:'In House'}"));
  process.exit(fails ? 1 : 0);
})();
