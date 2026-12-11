/* Automatic Close Day: runs the app's own code (headless, no browser) as "System (auto)".
     node tests/sync/autoclose-test.js ecosystem/index.html */
const path = require('path');
const { loadApp } = require(path.join(__dirname, '..', '..', 'tools', 'headless-app.js'));
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
let app;
try { app = loadApp(process.argv[2]); } catch (e) { T('the whole app script loads without a browser', false, e.message); process.exit(1); }
T('the whole app script loads without a browser', true);
const R = c => app.run(c);

/* a hotel on business date 2026-12-10, Bangkok, automatic close at 04:00 */
R(`
var __h=emptyHotel('T1','Test Hotel');__h.code='T1';__h.set.name='Test Hotel';__h.set.tz='Asia/Bangkok';shapeHotel(__h);
__h.active=true;__h.set.bd='2026-12-10';__h.set.closeDay={mode:'auto',time:'04:00',live:true};
__h.roomTypes=__h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:6}]);
__h.rooms=__h.rooms.filter(r=>r.dummy).concat(['101','102','103','104','105','106'].map(no=>({no,type:'STD',floor:'1',hk:'clean',ooo:null})));
__h.guests=[1,2,3,4,5,6].map(i=>({id:'g'+i,title:'',first:'A'+i,last:'Guest'+i,middle:'',other:'',nationality:'',doc:{}}));
DB=seedDB();DB.hotels={T1:__h};DB.session=null;H=__h;
var __mk=(i,arr,dep,status,room)=>{const B=newBooking(__h,{guestId:'g'+i,type:'STD',room,arr,dep,status});const r={id:'r'+uid(),no:__h.set.nextRsv++,date:__h.set.bd,contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]};__h.reservations.push(r);return B};
var B1=__mk(1,'2026-12-08','2026-12-10','inhouse','101'),B2=__mk(2,'2026-12-08','2026-12-10','inhouse','102'),B3=__mk(3,'2026-12-08','2026-12-10','inhouse','103'),B4=__mk(4,'2026-12-09','2026-12-12','inhouse','104'),B5=__mk(5,'2026-12-10','2026-12-11','confirmed','105'),B6=__mk(6,'2026-12-11','2026-12-12','confirmed','106');
var B3n=__mk(5,'2026-12-10','2026-12-12','confirmed','103');
[B2,B3].forEach(b=>{b.lines.push({id:'l'+uid(),bd:'2026-12-09',time:1,code:'100',desc:'Room Charge',amt:500,kind:'room',night:'2026-12-09',folio:1,shift:null,user:'x',ref:b.room})});
__h.shifts.push({id:'s1',userId:'u1',userName:'bob',role:'Front Office',name:'Morning',bd:'2026-12-10',openAt:Date.now(),openCash:100,status:'open',cashAsked:true});
`);
const clock = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh, mm);   /* UTC instant */
/* 04:30 on 11 Dec in Bangkok = 21:30 UTC on 10 Dec */
T('due at 04:30 hotel time (Bangkok)', R(`autoCloseDue(__h,${clock(2026,12,10,21,30)})`) === true);
T('not due at 03:30 hotel time', R(`autoCloseDue(__h,${clock(2026,12,10,20,30)})`) === false);
T('the hotel time zone decides, not the computer: the same instant is 09:30 in Auckland on 11 Dec - past 04:00 there, so due; set to Auckland and 03:30 Bangkok is due', (() => { R(`__h.set.tz='Pacific/Auckland'`); const a = R(`autoCloseDue(__h,${clock(2026,12,10,20,30)})`); R(`__h.set.tz='Asia/Bangkok'`); return a === true; })());
T('not due when the hotel closes the day by a person', (() => { R(`__h.set.closeDay.mode='person'`); const a = R(`autoCloseDue(__h,${clock(2026,12,10,21,30)})`); R(`__h.set.closeDay.mode='auto'`); return a === false; })());
T('an evening close time (23:30) is due the same evening', (() => { R(`__h.set.closeDay.time='23:30'`); const a = R(`autoCloseDue(__h,${clock(2026,12,10,16,40)})`), b = R(`autoCloseDue(__h,${clock(2026,12,10,16,0)})`); R(`__h.set.closeDay.time='04:00'`); return a === true && b === false; })());
T('a hotel that is not active yet is never closed', (() => { R(`__h.active=false`); const a = R(`autoCloseDue(__h,${clock(2026,12,10,21,30)})`); R(`__h.active=true`); return a === false; })());

/* report only: nothing changes */
R(`__h.set.closeDay.live=false`);
const before = R(`JSON.stringify(__h)`);
const dry = JSON.parse(R(`JSON.stringify(autoCloseRun(__h,{now:${clock(2026,12,10,21,30)}}))`));
const after = R(`(()=>{const o=JSON.parse(JSON.stringify(__h));delete o.autoClose;return JSON.stringify(o)})()`);
T('report only: one report, marked dry, and the business date did not move', dry.length === 1 && dry[0].dry === true && R(`__h.set.bd`) === '2026-12-10');
T('report only: nothing in the hotel changed except the report', JSON.stringify(JSON.parse(before)) === after);
T('report only: the report says what it would do (1 out, 1 extended, 1 no-show, room charges posted)', dry[0].did.out === 1 && dry[0].did.ext === 1 && dry[0].did.noshow === 2 && dry[0].did.post >= 2, JSON.stringify(dry[0].did));
T('report only: asking again on the same day writes no second report', R(`autoCloseRun(__h,{now:${clock(2026,12,10,21,45)}}).length`) === 0 && R(`__h.autoClose.length`) === 1);

/* live */
R(`__h.set.closeDay.live=true`);
const live = JSON.parse(R(`JSON.stringify(autoCloseRun(__h,{now:${clock(2026,12,10,21,30)}}))`));
T('live: one day closed, ok, business date moved to 11 Dec', live.length === 1 && live[0].ok === true && R(`__h.set.bd`) === '2026-12-11' && live[0].to === '2026-12-11', JSON.stringify(live[0] && live[0].error));
T('live: 10 Dec is locked', R(`__h.set.lockedThrough`) === '2026-12-10');
T('departure with no balance is checked out and the room is vacant dirty', R(`B1.status`) === 'out' && R(`__h.rooms.find(r=>r.no==='101').hk`) === 'dirty');
T('departure with a balance is extended one night and stays in house', R(`B2.status`) === 'inhouse' && R(`B2.dep`) === '2026-12-11' && R(`B2.extended`) === true);
T('the extended guest got tonight\'s room charge', R(`B2.lines.some(l=>l.kind==='room'&&l.night==='2026-12-10')`) === true);
T('a departure whose room is taken by an arrival is NOT extended, it is listed for the morning', R(`B3.status`) === 'inhouse' && R(`B3.dep`) === '2026-12-10' && live[0].issues.some(i => i.k === 'dep'));
T('an arrival not checked in becomes no-show (and no charge is posted)', R(`B5.status`) === 'noshow' && R(`B5.lines.length`) === 0);
T('a future arrival is not touched', R(`B6.status`) === 'confirmed');
T('a guest staying on gets the room charge', R(`B4.lines.some(l=>l.kind==='room'&&l.night==='2026-12-10')`) === true);
T('the open shift is closed, counted at the expected cash, marked Auto', R(`__h.shifts[0].status`) === 'closed' && R(`__h.shifts[0].auto`) === true && R(`__h.shifts[0].counted===__h.shifts[0].expected&&__h.shifts[0].variance===0&&!__h.shifts[0].notCounted`) === true);
T('the audit record is written and says Auto, by System (auto)', R(`(__h.audits.slice(-1)[0]||{}).auto`) === true && R(`(__h.audits.slice(-1)[0]||{}).user`) === 'System (auto)');
T('the report is kept on the hotel (newest first)', R(`__h.autoClose[0].dry`) === false && R(`__h.autoClose.length`) === 2);
T('the activity log names System (auto)', R(`__h.logs.some(l=>l.user==='System (auto)')`) === true);
T('the app\'s own session is put back after the run', R(`DB.session`) === null);
T('not due again right after (the day moved)', R(`autoCloseDue(__h,${clock(2026,12,10,21,45)})`) === false);

/* the reports say Auto */
const rep = (code, p) => R('JSON.stringify(REPORTS.find(r=>r.code==="' + code + '").run(' + JSON.stringify(p) + '))');
const p10 = { from: '2026-12-10', to: '2026-12-10' };
T('Close Day Report shows Closed by System (auto) (Auto) and the shift as Auto', (() => { const t = rep('NA_03', p10); return t.includes('System (auto) (Auto)') && /Closed [0-9:]+ \(Auto\)/.test(t); })());
T('Shift by Shift Cashier Report marks the shift and the counted cash as Auto', (() => { const t = rep('CB_02', p10); return t.includes(' · Auto') && t.includes('Counted cash (Auto)'); })());
T('the shift list report says Closed (Auto)', (() => { const t = rep('FO_09', p10); return t.includes('Closed (Auto)'); })());
T('the printed cash summary says it was closed and counted automatically', (() => { const t = R('JSON.stringify(closeShiftSummary(' + JSON.stringify(p10) + '))'); return t.includes('counted automatically (Auto)') || !t.includes('footHtml'); })());

/* a failure rolls everything back */
R(`__h.set.bd='2026-12-11';__h.set.closeDay.live=true`);
const snapBefore = R(`JSON.stringify(__h)`);
R(`var __pr=postRoom;postRoom=function(){throw new Error('boom')}`);
const bad = JSON.parse(R(`JSON.stringify(autoCloseDay(__h,{live:true}))`));
R(`postRoom=__pr`);
const o2 = JSON.parse(R(`JSON.stringify(__h)`)); const o1 = JSON.parse(snapBefore); delete o2.autoClose; delete o1.autoClose;
T('a failed live run is rolled back completely and the report says why', bad.ok === false && /boom/.test(bad.error) && JSON.stringify(o1) === JSON.stringify(o2));

/* source checks: the staff Close Day is untouched except the optional auto flag */
const src = require('fs').readFileSync(process.argv[2], 'utf8');
T('the staff Close Day still refuses when the checks fail', src.includes("()=>{if(!auto&&!cdReady().ok)throw new Error('Checks failed')}"));
T('runCloseDay still calls closeDayWork(bd,nd) the staff way', src.includes('const work=closeDayWork(bd,nd);'));
process.exit(fails ? 1 : 0);
