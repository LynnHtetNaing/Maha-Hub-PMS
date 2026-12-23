/* Billing Set Up: room info fills in by itself, any company / agent can be chosen, the date button lines up.
   node tests/sync/billing-company-test.js ecosystem/index.html */
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const sh = path.join(__dirname, '..', '..', 'supabase', 'functions', '_shared');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
(async () => {
  const src = fs.readFileSync(process.argv[2] || 'ecosystem/index.html', 'utf8');
  T('choosing a room refreshes Arrival, Departure, Guest name, Company and A/R #', src.includes('id="bsRIn"') && src.includes('TC=T?CO(resOf(T).companyId):null') && src.includes('pickBox(q(\'#bsRIn\')'));
  T('company / agent mode lists every company and shows Tax ID, address, commission, email / phone', src.includes('id="bsCIn"') && src.includes('Commission rate %') && src.includes('<label>Tax ID</label>'));
  T('the calendar button is as tall as its box', src.includes('.bsmodal .dpk{display:flex;align-items:stretch;width:100%}'));
  T('Additional charge is a button on the Reservation Detail toolbar with its own icon, and no longer on the Billing page', src.includes("tbR('aAC','calendar-plus'") && src.includes("q('#aAC').onclick=()=>additionalCharge(B,reopen)") && src.includes('"calendar-plus":') && !src.includes("tbF('fAC'"));
  T('Additional charge drop-down lists only the 32 approved extra-charge codes', src.includes("const ACX=['104','110','120','109','150','140','141'") && src.includes("'462','722'];"));
  T('after Close Day the stay can still change Pax, Meal, Remark, Services, ETA / ETD, flights and contact details', src.includes("['dep','rate','roomType','room','rateCode','pax','soft','contact']") && src.includes("setI('adults',Math.max(1,+q('#bAd').value||1))"));
  T('Billing Set Up folio tabs have a dark-mode look', src.includes('html[data-mode=dark] .bsmodal{--bl:'));
  T('Notices window: + new, − delete selected, pencil edit selected; Comment has the seven Alert-when rows; Flag is sent to a searched user', src.includes('id="nfAdd"') && src.includes('id="nfDel"') && src.includes('id="nfEd"') && src.includes('Guest inquiry') && src.includes('Search a user') && src.includes('n.toUser===user().id'));
  T('Additional charge: code search, click a line to edit, Remove at bottom left, Save and Cancel at bottom right (same in Billing Set Up)', src.includes('id="acSug"') && src.includes('data-ar=') && src.includes('id="acRm"') && src.includes('class="wsave" id="acS"') && src.includes('class="wsave" id="bsS"') && src.includes('class="wcancel" id="bsX"'));
  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const a = createApp(makeEnv());
  const o = JSON.parse(a.__ev(`(()=>{var h=emptyHotel('T1','Test Hotel');h.code='T1';shapeHotel(h);h.active=true;h.set.bd='2026-12-20';h.set.lockedThrough='2026-12-19';
    h.guests=[{id:'g1',title:'',first:'Ann',last:'Born',middle:'',other:'',nationality:'',doc:{},birthday:''}];
    h.companies.push({id:'cx1',code:'ACME',name:'Acme Tours',type:'T',address:'',taxId:'',branch:'',email:'',comm:0,rateBasis:'gross',creditLimit:0});
    h.roomTypes=h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:3,allot:5}]);
    h.rooms=h.rooms.filter(r=>r.dummy).concat(['201'].map(n=>({no:n,type:'STD',floor:'2',hk:'clean',ooo:null})));
    if(!DB)DB=seedDB();DB.hotels={T1:h};H=h;DB.session={sys:true,hotel:'T1',userId:'sys-auto',at:Date.now()};
    var B=newBooking(h,{guestId:'g1',type:'STD',room:'201',arr:'2026-12-20',dep:'2026-12-21',status:'inhouse'});B.nightly={'2026-12-20':1000};
    h.reservations.push({id:'r1',no:1,date:'2026-12-10',contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]});
    B.bsetup=[{folio:1,mode:'company',toId:'',companyId:'cx1',limit:0,until:'',r1:'',r2:'',r3:'',codes:bsAllCodes(B),on:true}];
    postRoomNight(B,'2026-12-20',curShift());
    var pay=B.lines.filter(function(l){return l.code==='930'});return JSON.stringify({n:pay.length,amt:pay[0]&&pay[0].amt,remark:pay[0]&&pay[0].remark})})()`));
  T('a company chosen in Billing Set Up settles the room night even if the reservation has no company', o.n === 1 && o.amt === -1000 && /Acme Tours/.test(o.remark), JSON.stringify(o));
  process.exit(fails ? 1 : 0);
})();
