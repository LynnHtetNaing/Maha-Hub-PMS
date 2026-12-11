/* The server side of the automatic Close Day: the generated app module, the planner and the files for Supabase.
     node tests/sync/closeday-server-test.js ecosystem/index.html */
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const html = process.argv[2] || path.join(root, 'ecosystem', 'index.html');
let fails = 0; const T = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' | ' + x : '')); if (!ok) fails++; };
const sh = path.join(root, 'supabase', 'functions', '_shared');
const rd = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

(async () => {
  /* the generated module is the app's own script, up to date */
  const core = rd(path.join(sh, 'maha-app-core.mjs'));
  const page = rd(html);
  const script = [...page.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
  T('maha-app-core.mjs holds the current app script exactly (run: node tools/build-app-core.js)', core.includes(script));
  T('the generated module builds no code from text on the server (no eval / new Function outside the test hook)', !/new Function\(/.test(core.replace(script, '')) && (core.replace(script, '').match(/\beval\(/g) || []).length === 1);

  const { createApp } = await import(pathToFileURL(path.join(sh, 'maha-app-core.mjs')).href);
  const { makeEnv } = await import(pathToFileURL(path.join(sh, 'app-env.mjs')).href);
  const { planClose } = await import(pathToFileURL(path.join(sh, 'closeday-run.mjs')).href);

  /* ---- a hotel, as the cloud holds it (one record each) ---- */
  const a1 = createApp(makeEnv()); T('the app loads on the server without a browser', typeof a1.assemble === 'function');
  const hotel0 = a1.__ev(`(()=>{
    var __h=emptyHotel('T1','Test Hotel');__h.code='T1';__h.set.name='Test Hotel';__h.set.tz='Asia/Bangkok';shapeHotel(__h);__h.active=true;
    __h.set.bd='2026-12-10';__h.set.closeDay={mode:'auto',time:'04:00',live:true};
    __h.roomTypes=__h.roomTypes.filter(t=>t.dummy).concat([{code:'STD',name:'Standard',base:1000,max:2,allot:6}]);
    __h.rooms=__h.rooms.filter(r=>r.dummy).concat(['101','102','103','104','105','106'].map(no=>({no,type:'STD',floor:'1',hk:'clean',ooo:null})));
    __h.guests=[1,2,3,4,5,6].map(i=>({id:'g'+i,title:'',first:'A'+i,last:'Guest'+i,middle:'',other:'',nationality:'',doc:{}}));
    if(!DB)DB=seedDB();DB.hotels={T1:__h};H=__h;
    var __mk=(i,arr,dep,status,room)=>{const B=newBooking(__h,{guestId:'g'+i,type:'STD',room,arr,dep,status});const r={id:'r'+uid(),no:__h.set.nextRsv++,date:__h.set.bd,contact:'x',reference:'',phone:'',fax:'',email:'',confirmation:'',companyId:'',bookings:[B],notifs:[]};__h.reservations.push(r);return B};
    var B1=__mk(1,'2026-12-08','2026-12-10','inhouse','101'),B2=__mk(2,'2026-12-08','2026-12-10','inhouse','102'),B4=__mk(4,'2026-12-09','2026-12-12','inhouse','104'),B5=__mk(5,'2026-12-10','2026-12-11','confirmed','105'),B6=__mk(6,'2026-12-11','2026-12-12','confirmed','106');
    B2.lines.push({id:'l'+uid(),bd:'2026-12-09',time:1,code:'100',desc:'Room Charge',amt:500,kind:'room',night:'2026-12-09',folio:1,shift:null,user:'x',ref:'102'});
    __h.shifts.push({id:'s1',userId:'u1',userName:'bob',role:'Front Office',name:'Morning',bd:'2026-12-10',openAt:Date.now(),openCash:100,status:'open',cashAsked:true});
    return __h})()`);
  let seq = 0;
  const cloud = a1.explode(hotel0).map(r => ({ collection: r.collection, key: r.key, data: r.data, deleted: false, version: 3, seq: ++seq }));
  T('the hotel becomes cloud records', cloud.length > 50, cloud.length + ' records');

  /* the round trip changes nothing: assemble then explode gives the same hashes */
  const a2 = createApp(makeEnv());
  const h0 = a2.assemble(cloud); a2.prepare(h0, 'T1');
  const rt = a2.explode(h0), byId = new Map(cloud.map(r => [r.collection + '|' + r.key, r]));
  const drift = rt.filter(r => !byId.has(r.collection + '|' + r.key) || a2.hashOf(byId.get(r.collection + '|' + r.key).data) !== r.hash);
  T('assemble then explode gives back the same records (nothing would be rewritten for no reason)', drift.length === 0, drift.slice(0, 3).map(d => d.collection + '/' + d.key).join(', '));

  const clock = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh, mm);
  /* ---- not due: nothing to do ---- */
  const none = planClose(createApp(makeEnv()), cloud, { code: 'T1', now: clock(2026, 12, 10, 20, 30) });
  T('not due yet (03:30 hotel time): no changes, no report', none.changes.length === 0 && none.reports.length === 0);

  /* ---- due, report only ---- */
  const dryCloud = cloud.map(r => r.collection === '$set' && r.key === 'closeDay' ? { ...r, data: { v: { mode: 'auto', time: '04:00', live: false } } } : r);
  const dry = planClose(createApp(makeEnv()), dryCloud, { code: 'T1', now: clock(2026, 12, 10, 21, 30) });
  T('report only: only the report is written, nothing else changes', dry.reports.length === 1 && dry.reports[0].dry === true && dry.changes.length >= 1 && dry.changes.every(c => c.collection === 'autoClose' || c.collection === '$obj' || c.collection === 'logs'), dry.changes.map(c => c.collection + '/' + c.key).join(', ').slice(0, 200));

  /* ---- due, live ---- */
  const live = planClose(createApp(makeEnv()), cloud, { code: 'T1', now: clock(2026, 12, 10, 21, 30) });
  const touched = new Set(live.changes.map(c => c.collection));
  T('live: one report, ok, business date moved', live.reports.length === 1 && live.reports[0].ok === true && live.reports[0].to === '2026-12-11', JSON.stringify(live.reports[0] && live.reports[0].error));
  T('live: bookings, rooms and the shift are written, each on the version it was read at (3); new records start at 0', ['reservations','rooms','shifts'].every(n => live.changes.some(c => c.collection === n)) && live.changes.filter(c => c.collection === 'reservations').every(c => c.base_version === 3) && live.changes.filter(c => c.collection === 'autoClose').every(c => c.base_version === 0));
  T('live: only what the close touches is written (reservations, rooms, shifts, audits, report, logs, dates)', [...touched].every(c => ['reservations', 'rooms', 'shifts', 'audits', 'autoClose', 'logs', '$set', '$obj'].includes(c)), [...touched].join(','));
  T('live: guests and untouched reservations are not rewritten', !live.changes.some(c => c.collection === 'guests') && live.changes.filter(c => c.collection === 'reservations').length <= 4);
  T('live: the business date record is changed', live.changes.some(c => c.collection === '$set' && c.key === 'bd' && c.data.v === '2026-12-11'));
  T('live: nothing is deleted', !live.changes.some(c => c.deleted));
  T('live: far fewer changes than records', live.changes.length < cloud.length * 0.5, live.changes.length + ' of ' + cloud.length);

  /* apply the changes to the fake cloud and read the hotel back, as a browser would */
  const applied = new Map(cloud.map(r => [r.collection + '|' + r.key, { ...r }]));
  live.changes.forEach(c => { const id = c.collection + '|' + c.key, o = applied.get(id); applied.set(id, { collection: c.collection, key: c.key, data: c.data, deleted: !!c.deleted, version: (o ? o.version : 0) + 1, seq: ++seq }); });
  const a3 = createApp(makeEnv()); const back = a3.assemble([...applied.values()].sort((x, y) => x.seq - y.seq));
  const out = JSON.parse(JSON.stringify(back));
  const bk = id => out.reservations.map(r => r.bookings[0]).find(b => b.guestId === id);
  T('read back: date moved, 10 Dec locked', out.set.bd === '2026-12-11' && out.set.lockedThrough === '2026-12-10');
  T('read back: B1 checked out, B2 extended and charged, B5 no-show, B6 untouched', bk('g1').status === 'out' && bk('g2').status === 'inhouse' && bk('g2').dep === '2026-12-11' && bk('g5').status === 'noshow' && bk('g6').status === 'confirmed');
  T('read back: the shift is closed and marked Auto, an audit says Auto, and the report is first in the list', out.shifts[0].auto === true && out.audits.slice(-1)[0].auto === true && out.autoClose[0].dry === false);

  /* ---- the same cloud closed twice by two servers: the second finds nothing due ---- */
  const again = planClose(createApp(makeEnv()), [...applied.values()].sort((x, y) => x.seq - y.seq), { code: 'T1', now: clock(2026, 12, 10, 21, 40) });
  T('right after a close, the next run finds nothing to do', again.changes.length === 0);

  /* ---- the files you deploy ---- */
  const fn = rd(path.join(root, 'supabase', 'functions', 'maha-close-day', 'index.ts'));
  const mig = fs.readdirSync(path.join(root, 'supabase', 'migrations')).filter(f => /closeday/i.test(f)).map(f => rd(path.join(root, 'supabase', 'migrations', f))).join('\n');
  T('the function imports the generated app module and the planner', fn.includes('maha-app-core.mjs') && fn.includes('closeday-run.mjs') && fn.includes('planClose'));
  T('the function writes through the system push (all or nothing) and takes a lock per hotel', fn.includes('maha_sync_push_system') && fn.includes('maha_closeday_lock'));
  T('the migration: system push is for the service role only, atomic, and the 15-minute schedule exists', /create or replace function public\.maha_sync_push_system/.test(mig) && /revoke all on function public\.maha_sync_push_system[^;]*from public, anon, authenticated/.test(mig) && /grant execute on function public\.maha_sync_push_system[^;]*to service_role/.test(mig) && /cron\.schedule\('maha-close-day-tick', '\*\/15 \* \* \* \*'/.test(mig));
  T('the migration raises on any conflict, so a close is never half written', /raise exception 'closeday-conflict'/.test(mig));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crashed | ' + (e && e.stack || e)); process.exit(1); });
