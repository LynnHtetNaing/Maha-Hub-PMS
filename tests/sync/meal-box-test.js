/* Meal box: BASE (normal), ADD (extra, same price on top) and FOC (free) for adults and children.
   node tests/sync/meal-box-test.js ecosystem/index.html */
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const src = fs.readFileSync(process.argv[2] || 'ecosystem/index.html', 'utf8');
  T('Meal box has Adult/Child rows with BASE, ADD and FOC and a Meal amt. on Reservation Detail and New Reservation',
    src.includes("mealGridHtml('b',") && src.includes("mealGridHtml('n',") && src.includes("mealBind(q,'b','bAd','bCh','bRc',B,E('b'))") && src.includes("mealBind(q,'n','nAd','nCh','nRc',null,true)")
    && src.includes('<b>BASE</b><b>ADD</b><b>FOC</b>') && !src.includes('Breakfast pax: adult / child'));
  T('panel titles have a still icon (no moving dot): Meal, Customer, Production, Services, Payment, Remark', ["ic('meal',15)} Meal","ic('chart',15)} Production","ic('star',15)} Services","ic('cash',15)} Payment","ic('note',15)} Remark","ic('user',15)} Customer"].every(x=>src.includes(x)));
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-20';h.set.lockedThrough='2026-12-19';
    h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:''}];
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:3,allot:5}]);
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201','202','203'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    h.rateCodes=h.rateCodes.filter(r=>r.code!=='RB').concat([{code:'RB',desc:'Room and breakfast',meal:'ABF',bfAdult:300,bfChild:150}]);
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;DB.session={sys:true,hotel:'T1',userId:'sys-auto',at:Date.now()};
    var mk=function(i,room,extra){var B=newBooking(h,Object.assign({guestId:'g1',type:'STD',room:room,arr:'2026-12-20',dep:'2026-12-21',status:'inhouse',rateCode:'RB',adults:2,children:0},extra||{}));
      B.nightly={'2026-12-20':1500};h.reservations.push({id:'r'+i,no:i,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});return B};
    var base=mk(1,'201'),foc=mk(2,'202',{abfFocA:1}),add=mk(3,'203',{abfAddA:1});
    var s=curShift();[base,foc,add].forEach(function(b){postRoomNight(b,'2026-12-20',s)});
    var pick=function(b,c){return b.lines.filter(function(l){return l.code===c}).map(function(l){return l.amt})};
    var d999=function(){var D=ensureDummyBooking(h);return D?D.lines.filter(function(l){return l.code==='201'}).map(function(l){return l.amt}):[]}();
    return JSON.stringify({baseRoom:pick(base,'100'),baseAbf:pick(base,'201'),focRoom:pick(foc,'100'),focAbf:pick(foc,'201'),addRoom:pick(add,'100'),addAbf:pick(add,'201'),d999:d999,
      amt:[mealAmtOf(base),mealAmtOf(foc),mealAmtOf(add)]})})()`));
  T('BASE only: 2 adults take 600 out of the 1500 rate', o.baseRoom[0] === 900 && o.baseAbf[0] === 600, JSON.stringify(o));
  T('FOC: 1 of 2 adults is free, so only 300 is split out and the room keeps 1200', o.focRoom[0] === 1200 && o.focAbf[0] === 300);
  T('ADD: 3 eat for 2 pax, the third is charged 300 on top and the room stays 900', o.addRoom[0] === 900 && o.addAbf[0] === 900);
  T('Meal amt. per night: BASE+ADD, FOC at zero', o.amt[0] === 600 && o.amt[1] === 300 && o.amt[2] === 900, JSON.stringify(o.amt));
  T('every breakfast charge has its D999 credit', o.d999.length === 3 && o.d999.reduce((x, y) => x + y, 0) === -(600 + 300 + 900), JSON.stringify(o.d999));
  process.exit(fails ? 1 : 0);
})();
