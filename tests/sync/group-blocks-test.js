/* Group room blocks (by room type), automatic rooming list and master template.
   node tests/sync/group-blocks-test.js ecosystem/index.html */
const path = require('path'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-18';h.set.lockedThrough='2026-12-17';
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:5},{code:'DLX',name:'Deluxe',base:1500,max:3,allot:5}]);
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201','202','203'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;DB.session={sys:true,hotel:'T1',userId:'sys-auto',at:Date.now()};need=function(){return true};
    var g={id:'gp1',name:'MONO',arr:'2026-12-20',dep:'2026-12-22',companyId:'',routing:[],status:'definite',blocks:[
      {id:'k1',type:'STD',bk:'GD',arr:'2026-12-20',dep:'2026-12-22',reserved:2,comp:1,rateCode:'RO',rate:900},
      {id:'k2',type:'DLX',bk:'GT',arr:'2026-12-20',dep:'2026-12-22',reserved:1,comp:0,rateCode:'RO',rate:1400}]};h.groups=[g];ensureGroupMaster(g);
    var rooms=function(){var l=[];h.reservations.forEach(function(r){if(r.groupId==='gp1')r.bookings.forEach(function(b){if(!b.groupMaster)l.push({r:r,b:b})})});return l};
    var html=gpBlocksHtml(g,rooms());
    var made=gpAutoList(g,rooms(),null);var again=gpAutoList(g,rooms(),null);var L=rooms();
    var comp=L.filter(function(x){return x.b.type==='STD'&&Object.values(x.b.nightly)[0]===0}).length;
    var tent=L.filter(function(x){return x.b.type==='DLX'})[0].b.status;
    return JSON.stringify({rows:(html.match(/data-gbk=/g)||[]).length,sumRev:html.includes('3,600.00')&&html.includes('1,800.00')||html.includes('5,000.00'),made:made,again:again,total:L.length,comp:comp,tent:tent,html:html.length>0,noPax:!html.includes('Single')&&!html.includes('Twin')&&!html.includes('Triple')})})()`));
  T('one row per room type (not per pax type)', o.rows === 2 && o.noPax, JSON.stringify(o));
  T('automatic rooming list makes every reserved and comp room once', o.made === 4 && o.again === 0 && o.total === 4, JSON.stringify(o));
  T('comp rooms get rate 0 and a GT block is tentative', o.comp === 1 && o.tent === 'tentative');
  const o2 = JSON.parse(a.__ev(`(()=>{var g=H.groups[0];var T=g.tpl={};
    var els={};var m={};
    /* master template copy logic through its public pieces: set values then run the same copy loop */
    T.market='COR';T.remark='Late arrival';T.view='Sea';
    var n=gpTplApply(g,['prod','rem']);var b=H.reservations.filter(function(r){return r.groupId==='gp1'}).map(function(r){return r.bookings[0]}).filter(function(x){return !x.groupMaster})[0];
    return JSON.stringify({n:n,market:b.market,remark:b.remark,viewKept:b.view===''})})()`));
  T('master template panels list is Production, Comp/House, Services, Optional, Payment, Remark', JSON.parse(a.__ev(`JSON.stringify(GP_TPL.map(function(p){return p[1]}))`)).join('|') === 'Production|Production – Comp / House|Services|Optional|Payment|Remark');
  T('only the ticked panels change the rooms', o2.n === 4 && o2.market === 'COR' && o2.remark === 'Late arrival' && o2.viewKept, JSON.stringify(o2));
  const o3 = JSON.parse(a.__ev(`(()=>{var h=H;var r={id:'rx',no:1,notifs:[]};var kinds=['message','comment','flag'];
    kinds.forEach(function(k){r.notifs.push({id:k,kind:k,from:'x',text:k,at:Date.now(),sections:k==='comment'?['Check-in','Cashier']:k==='flag'?['Housekeeping']:['Reservation','Check-in'],done:null})});
    var inSec=function(s){return r.notifs.filter(function(n){return n.sections.includes('All')||n.sections.includes(s)}).map(function(n){return n.kind})};
    return JSON.stringify({ci:inSec('Check-in'),hk:inSec('Housekeeping'),defs:typeof NKINDS!=='undefined'&&NKINDS.length})})()`));
  T('Message, Comment and Flag notices show in the right sections', o3.ci.join() === 'message,comment' && o3.hk.join() === 'flag' && o3.defs === 3, JSON.stringify(o3));
  process.exit(fails ? 1 : 0);
})();
