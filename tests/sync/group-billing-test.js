/* Group billing tab: every room of the group with Folio 1-4 and Total, the group total, and the show switches.
   node tests/sync/group-billing-test.js ecosystem/index.html */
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
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201','202','203'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;
    var g={id:'gp1',name:'MONO',arr:'2026-12-17',dep:'2026-12-20',companyId:'',routing:[],status:'definite'};h.groups=[g];var M=ensureGroupMaster(g);
    var rooms=[];['201','202'].forEach(function(n,i){var B=newBooking(h,{guestId:'g1',type:'STD',room:n,arr:'2026-12-17',dep:'2026-12-20',status:'inhouse'});h.reservations.push({id:'r'+i,no:10+i,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[],groupId:'gp1'});rooms.push({b:B})});
    postRoomNight(rooms[0].b,'2026-12-18',curShift());postRoomNight(rooms[1].b,'2026-12-18',curShift());
    var html=gpBillingHtml(g,M,rooms);gpShow.inh=false;var none=gpBillingHtml(g,M,rooms);gpShow.inh=true;gpShow.rate=true;var withRate=gpBillingHtml(g,M,rooms);
    return JSON.stringify({rows:(html.match(/data-gfol=/g)||[]).length,folios:['Folio 1','Folio 2','Folio 3','Folio 4','Total'].every(function(x){return html.includes(x)}),total:html.includes('2,000.00'),noneRows:(none.match(/data-gfol=/g)||[]).length,rate:withRate.includes('Rate code')})})()`));
  T('one row for the master folio and each room, with Folio 1-4 and Total', o.rows === 3 && o.folios, JSON.stringify(o));
  T('the group total is the sum of every folio', o.total);
  T('Show in-house guests off hides the in-house rooms (master stays)', o.noneRows === 1);
  T('Show rate and rate code adds the two columns', o.rate);
  const o2 = JSON.parse(a.__ev(`(()=>{var g=H.groups[0];var rooms=[];H.reservations.forEach(function(r){if(r.groupId==='gp1')r.bookings.forEach(function(b){if(!b.groupMaster)rooms.push({b:b})})});
    need=function(){return true};var b=rooms[0].b;b.status='confirmed';b.room=null;
    var before=b.room;gpAction('auto',g,rooms);var after=b.room;
    return JSON.stringify({before:before,assigned:!!after&&['201','202'].indexOf(after)>=0||after==='203'})})()`));
  T('Auto room assignment gives a free room of the same type to a group reservation without a room', o2.before === null && o2.assigned, JSON.stringify(o2));
  process.exit(fails ? 1 : 0);
})();
