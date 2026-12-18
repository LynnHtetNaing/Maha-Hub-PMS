/* Provider > Shifts & Close day > "Post missed nights": a guest still in house past the days that already closed gets the room charge
   for every night that was never charged, each on its real date, at the guest's own rate. Nothing else changes.
     node tests/sync/missed-room-nights-test.js ecosystem/index.html */
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '..', '..'), sh = path.join(root, 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const out = JSON.parse(a.__ev(`(()=>{
    var __h=emptyHotel('T1','Test Hotel');__h.code='T1';__h.set.name='Test Hotel';__h.set.tz='Asia/Bangkok';shapeHotel(__h);__h.active=true;
    __h.set.bd='2026-12-18';
    __h.roomTypes=__h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1500,max:2,allot:4}]);
    __h.rooms=__h.rooms.filter(r=>r.dummy).concat(['101','102','103'].map(no=>({no,type:'STD',floor:'1',hk:'clean',ooo:null})));
    __h.guests=[1,2,3].map(i=>({id:'g'+i,title:'',first:'A'+i,last:'Guest'+i,middle:'',other:'',nationality:'',doc:{}}));
    if(!DB)DB=seedDB();DB.hotels={T1:__h};H=__h;
    var __mk=(i,arr,dep,status,room)=>{const B=newBooking(__h,{guestId:'g'+i,type:'STD',room,arr,dep,status});const r={id:'r'+uid(),no:__h.set.nextRsv++,date:__h.set.bd,contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]};__h.reservations.push(r);return B};
    var rl=(B,d)=>B.lines.push({id:'l'+uid(),bd:d,time:1,code:'100',desc:'Room Charge',amt:1500,kind:'room',night:d,folio:1,shift:null,user:'x',ref:B.room});
    /* B1: charged 06,07; extended to 19; nights 08..17 missed (10).  B2: charged up to 17, nothing missed.  B3: checked out, never touched */
    var B1=__mk(1,'2026-12-06','2026-12-19','inhouse','101');rl(B1,'2026-12-06');rl(B1,'2026-12-07');
    var B2=__mk(2,'2026-12-10','2026-12-19','inhouse','102');for(var d=10;d<=17;d++)rl(B2,'2026-12-'+d);
    var B3=__mk(3,'2026-12-06','2026-12-09','out','103');
    var before=missedRoomNights(__h).map(x=>x.b.room+':'+x.nights.length);
    var r=postMissedRoomNights(__h);
    var after=missedRoomNights(__h).length;
    var l1=B1.lines.filter(l=>l.kind==='room').map(l=>l.night+'|'+l.bd+'|'+l.amt).sort();
    return JSON.stringify({before,r,after,l1,b2:B2.lines.length,b3:B3.lines.length,bd:__h.set.bd,locked:__h.set.lockedThrough||null,remark:B1.lines.filter(l=>l.night==='2026-12-12')[0].remark,user:B1.lines.filter(l=>l.night==='2026-12-12')[0].user})})()`));
  T('only the guest with missed nights is listed (room 101, 10 nights)', JSON.stringify(out.before) === JSON.stringify(['101:10']), JSON.stringify(out.before));
  T('10 nights posted for 1 guest', out.r.nights === 10 && out.r.guests === 1);
  T('each night is posted on its own date at the guest\'s rate (06..17, 1500 each)', out.l1.length === 12 && out.l1[0] === '2026-12-06|2026-12-06|1500' && out.l1[11] === '2026-12-17|2026-12-17|1500' && out.l1.every(x => x.split('|')[0] === x.split('|')[1] && x.endsWith('|1500')), out.l1.join(' '));
  T('running it again posts nothing more', out.after === 0);
  T('other guests are untouched (the checked-out guest has no lines; the up-to-date guest keeps 8)', out.b3 === 0 && out.b2 === 8);
  T('the business date does not move', out.bd === '2026-12-18');
  T('the new lines say they were posted later, by the system', /Missed/.test(out.remark) && /System/.test(out.user), out.remark + ' / ' + out.user);
  process.exit(fails ? 1 : 0);
})();
