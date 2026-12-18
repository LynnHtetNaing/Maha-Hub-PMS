/* Additional Charge: posted by itself at Close Day with the room night (Daily, every N days, weekly, monthly, once), once per night,
   and routed with Billing Set Up when its code is ticked. node tests/sync/additional-charge-test.js ecosystem/index.html */
const path = require('path'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-18';h.set.lockedThrough='2026-12-17';
    h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:''}];
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:3}]);
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201','202'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;
    var mk=function(i,room){var B=newBooking(h,{guestId:'g1',type:'STD',room:room,arr:'2026-12-17',dep:'2026-12-25',status:'inhouse'});h.reservations.push({id:'r'+i,no:i,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});return B};
    var A=mk(1,'201'),B2=mk(2,'202');
    B2.extras=[{id:'e1',code:'150',desc:'Extra Bed',type:'every1',amt:300,pax:1,paxch:0,from:'2026-12-18',to:'2026-12-24',folio:1},
               {id:'e2',code:'109',desc:'Extra Person Charge',type:'every2',amt:200,pax:0,paxch:1,from:'2026-12-18',to:'2026-12-24',folio:1}];
    var s=curShift(),cnt=function(b,c){return b.lines.filter(function(l){return l.code===c}).length};
    var days=['2026-12-18','2026-12-19','2026-12-20','2026-12-21'];days.forEach(function(d){postRoomNight(B2,d,s)});
    postRoomNight(B2,'2026-12-18',s);
    var daily=cnt(B2,'150'),every2=cnt(B2,'109'),again=B2.lines.filter(function(l){return l.code==='150'&&l.bd==='2026-12-18'}).length;
    var days150=extraDays(B2.extras[0]),days109=extraDays(B2.extras[1]);
    var wk={type:'weekly',from:'2026-12-01',to:'2026-12-31'},wd=extraDue(wk,'2026-12-08')&&!extraDue(wk,'2026-12-09');
    var mo={type:'monthly',from:'2026-12-18',to:'2027-03-31'},md=extraDue(mo,'2027-01-18')&&!extraDue(mo,'2027-01-19');
    var once={type:'once',from:'2026-12-18',to:'2026-12-24'},od=extraDue(once,'2026-12-18')&&!extraDue(once,'2026-12-19');
    B2.bsetup=[{folio:1,mode:'room',toId:A.id,limit:0,until:'',codes:[{code:'100',desc:'Room Charge',limit:0,exp:'',on:true},{code:'150',desc:'Extra Bed',limit:0,exp:'',on:true}],on:true}];
    postRoomNight(B2,'2026-12-22',s);
    var routed=A.lines.filter(function(l){return l.code==='150'&&l.via===B2.id}).length,own109=B2.lines.filter(function(l){return l.code==='109'&&l.bd==='2026-12-22'}).length;
    return JSON.stringify({daily,every2,again,days150,days109,wd,md,od,routed,own109})})()`));
  T('Daily posts every night, Every 2 days posts every other night', o.daily === 4 && o.every2 === 2, JSON.stringify([o.daily, o.every2]));
  T('the same night is never posted twice', o.again === 1);
  T('Days column counts the nights the charge will post', o.days150 === 7 && o.days109 === 4, JSON.stringify([o.days150, o.days109]));
  T('Weekly, Monthly and Once pick the right nights', o.wd && o.md && o.od, JSON.stringify([o.wd, o.md, o.od]));
  T('with Billing Set Up the ticked code goes to the receiving room, an unticked code stays on its own room', o.routed === 1 && o.own109 === 1, JSON.stringify([o.routed, o.own109]));
  process.exit(fails ? 1 : 0);
})();
