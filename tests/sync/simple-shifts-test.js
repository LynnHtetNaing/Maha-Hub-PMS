/* Simple shifts: a shift is only a label chosen at sign-in, opening and closing cash are optional personal records, a closed shift opens again on the same
   business date, and Close Day never waits for shifts. The provider can switch a hotel back to strict.
     node tests/sync/simple-shifts-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('code not found: ' + a); return src.slice(i, j); };

/* ---- the rule ---- */
T('Simple shifts is on by default for every hotel', /simpleShifts:true,/.test(cut('const DEFAULT_RULES={', '};')));
T('the provider sees it as a rule of the hotel', src.includes("{k:'simpleShifts',title:'Simple shifts'"));
const code = cut('const SIMPLE_FORCED=', 'function ruleOn(h,k){') + src.slice(src.indexOf('function ruleOn(h,k){'), src.indexOf('\n', src.indexOf('function ruleOn(h,k){')));
const mk = rules => {
  const h = { set: { rules: Object.assign({ flexibleShiftLogin: false, blockClosedShiftReopen: true, requireOtherCashiersClosedForCloseDay: true, requireDayShiftsForCloseDay: true }, rules) } };
  const api = new Function('H', 'shapeHotel', 'DEFAULT_RULES', code + ';return {ruleOn,ruleOnStrict,simpleShifts}')(h, () => {}, { blockClosedShiftReopen: true });
  return { h, api };
};
let { h, api } = mk({});
T('Simple shifts (not stored = on): flexible sign-in on, reopen not blocked, Close Day does not wait for cashiers or day shifts',
  api.ruleOnStrict(h, 'flexibleShiftLogin') === true && api.ruleOn(h, 'blockClosedShiftReopen') === false && api.ruleOn(h, 'requireOtherCashiersClosedForCloseDay') === false && api.ruleOnStrict(h, 'requireDayShiftsForCloseDay') === false && api.simpleShifts(h) === true);
({ h, api } = mk({ simpleShifts: false }));
T('switched back to strict: the four rules follow what is stored for the hotel again',
  api.ruleOnStrict(h, 'flexibleShiftLogin') === false && api.ruleOn(h, 'blockClosedShiftReopen') === true && api.ruleOn(h, 'requireOtherCashiersClosedForCloseDay') === true && api.ruleOnStrict(h, 'requireDayShiftsForCloseDay') === true && api.simpleShifts(h) === false);
T('rules that are not shift rules are not touched', mk({}).api.ruleOn(mk({}).h, 'someOtherRule') === true);
T("the provider's rules page shows what is stored and says when a rule is not used", src.includes("(r.off?H.set.rules[r.k]===true:H.set.rules[r.k]!==false)") && src.includes('(not used while Simple shifts is on)'));

/* ---- the sign-in box ---- */
const defs = new Function(cut('const SHIFT_DEFS=', 'const LG_CLOCK=') + ';return {SHIFT_DEFS,shiftLabel}')();
T('the choices read like "Morning Shift (M) - 06:00 - 14:00"', defs.shiftLabel(defs.SHIFT_DEFS[0]) === 'Morning Shift (M) - 06:00 - 14:00' && defs.shiftLabel(defs.SHIFT_DEFS[1]) === 'Afternoon Shift (A) - 14:00 - 22:00' && defs.shiftLabel(defs.SHIFT_DEFS[2]) === 'Night Shift (N) - 22:00 - 06:00');
T('one Shift line under the password: a drop-down you must choose from, nothing chosen for the person', src.includes('<label id="shWrap"><span>Shift</span>') && src.includes('<select id="lgShiftSel" aria-label="Shift" required><option value="" disabled selected>Select your shift</option>'));
T('the old row of shift boxes is gone', !src.includes('data-shift="${s}"') && !/\$\$\('\[data-shift\]'\)/.test(src));
T('the shift that fits the time now is marked, the person still has to choose', src.includes("(d[0]===nowShift?'  \\u00b7 now':'')") && !src.includes('setShift(lgShift||suggestShift())'));
T('signing in without choosing a shift is refused before anything is sent', src.includes("if(shOn&&!lgShift){err.textContent='Choose your shift.'"));
T('the sign-in box has no cash field any more: the Opening Shift Cash pop-up comes after sign-in', !src.includes('id="lgCash"') && !src.includes('<label id="cashWrap">') && src.includes('function openingCashScreen(s){'));
T('there are no more no-shift people at the Maha PMS sign-in (only Maha Booking and the other systems skip the shift)', src.includes("if(lgTargetSys&&lgTargetSys!=='hub'){s={name:'No shift'}") && !src.includes("if(shiftless(u)||(lgTargetSys&&lgTargetSys!=='hub'))"));

/* ---- opening, reopening, cash ---- */
const login = cut("fails=0;H=h;const flexS=ruleOnStrict(h,'flexibleShiftLogin'),simple=simpleShifts(h);", 'writeLiveSession(DB.session);saveDB();enterStaffSystem(h)}}');
T('a closed shift of the same person, shift and business date opens again: the same record, nothing cleared, the last count kept in a trail', login.includes('x.bd===h.set.bd&&x.status===\'closed\'') && login.includes('closed.reopens=(closed.reopens||[]).concat([{at:Date.now(),closedAt:closed.closeAt,expected:closed.expected,counted:closed.counted') && login.includes("closed.status='open';delete closed.closeAt;delete closed.notCounted;") && !login.includes("'counted','variance'"));
T('only the same business date: after Close Day a new shift opens for the new date (an older closed shift is never touched)', login.includes('x.bd===h.set.bd&&x.status===\'closed\''));
T('opening cash is tied to each person separately (openCash of their own shift), never matched with anybody else', src.includes('else s.openCash=typed;') && !login.includes('cashTyped') && login.includes('cashAsked:false'));
T('strict mode keeps its shared float (asked in the pop-up, must match) and the "cannot reopen" message', login.includes('is already closed. The provider must allow it to be opened again.') && src.includes("This does not match the opening float of the '+sh1(s.name)+' shift") && src.includes('const strict=!simpleShifts(H);'));
T('the log says when a shift was opened again', login.includes('Opened ${sh1(s.name)} shift again'));

/* ---- closing, Close Day, reports ---- */
T('closing a shift without a count is allowed (saved as "not counted", never as a difference of 0.00)', src.includes("if(simple&&String($('#csC',el).value).trim()===''){") && src.includes('notCounted:true,note:$(\'#csN\',el).value.trim()}'));
T('the closing float is only asked in strict mode, and nothing restricts the close (a currency left blank, any float amount)', src.includes("if(cfRaw===''&&!simple){") && src.includes("cb[k]=raw===''?((ex===0||simple)?ex:null):r2(+raw);") && src.includes('if(!simple&&(cf<0||cf>cnt+0.004)){'));
T('the shift float panel and the opening cash row work as before', src.includes('const sfPanel=flexNow?`') && src.includes('<tr><td>Opening cash</td><td class="n">${m2(t.open)}</td></tr>'));
T('after a reopen the shift page shows the last count', src.includes('Last count before this shift was opened again'));
T('Close Day closes shifts left open as "not counted"', src.includes("notCounted:true,note:'Closed by Close Day - not counted'"));
T('Close Day does not wait for other cashiers (the rule is forced off) and flexible Close Day closes the rest', src.includes("if(ruleOn(H,'requireOtherCashiersClosedForCloseDay'))H.shifts.filter") && src.includes("if(ruleOnStrict(H,'flexibleShiftLogin'))H.shifts.filter(x=>x.status==='open'&&!x.virtual).forEach"));
T('reports say "Not counted" and leave those shifts out of the count and difference totals', (src.match(/Not counted/g) || []).length >= 5 && src.includes('s.notCounted?0:+s.counted||0'));

/* ---- short names everywhere a shift is shown (M, A, N) ---- */
const sh = new Function(cut('const SHIFT_DEFS=', 'const shiftLabel=') + 'function sh1(n){const d=SHIFT_DEFS.find(x=>x[0]===n);return d?d[1]:(n==null?\'\':String(n))};return sh1')();
T('a shift is shown as M, A or N; Provider, No shift and empty stay as they are', sh('Morning') === 'M' && sh('Afternoon') === 'A' && sh('Night') === 'N' && sh('Provider') === 'Provider' && sh('No shift') === 'No shift' && sh('') === '' && sh(undefined) === '');
T('the helper is the one in the page', src.includes("function sh1(n){const d=SHIFT_DEFS.find(x=>x[0]===n);return d?d[1]:(n==null?'':String(n))}"));
T('the top bar and phone bar show the letter', (src.match(/' · '\+esc\(sh1\(curShift\(\)\.name\)\)/g) || []).length >= 2);
T('folio lists, line info and every history show the letter', src.includes('esc(sh1(x.l.shiftName))') && src.includes('esc(sh1(l.shiftName||\'\'))') && src.includes('<td>${esc(sh1(h.shift))}</td>') && src.includes('esc(sh1(x.h.shift))'));
T('the user logs, cash handover and Close Day messages show the letter', src.includes("esc(sh1(x.shift||''))") && src.includes('from the ${sh1(x.fromShift)} shift') && src.includes("sh1(nm)+' shift of '"));
T('the shift page, other open shifts and the provider list show the letter', src.includes('${esc(sh1(s.name))} shift · opened') && src.includes('<td>${sh1(o.name)}</td>') && src.includes('<td>${esc(sh1(s.name))}</td><td>${fd(s.bd)}</td>'));
T('the log lines written for shifts use the letter', src.includes('Closed ${sh1(s.name)} shift (not counted)') && src.includes('Signed in, continued ${sh1(s.name)} shift') && src.includes("sh1(x.name)+' shift at its expected cash'"));
T('the report columns show the letter (lines, rebates, adjustments, refunds, amendments, cash movements, shift lists)', (src.match(/sh1\((?:[a-z]+\.)+shiftName\)/g) || []).length >= 9 && src.includes('sh1(x.h.shift)]') && src.includes("sh1(x.shift||'')]") && src.includes('c:[fd(s.bd),sh1(s.name),s.userName||') && src.includes('Shift : ${sh1(s.name)} · '));
T('only the sign-in list keeps the full names, so a person picks from clear words', defs.shiftLabel(defs.SHIFT_DEFS[2]) === 'Night Shift (N) - 22:00 - 06:00');

/* ---- the Opening Shift Cash pop-up, and one shift for everybody ---- */
const flow = cut('async function chooseAreaAndEnter(', 'const multi=props&&props.length>1');
T('the pop-up comes first: after the "subscription ended" page check, before the subscription notice and before the Frontend / Backend choice', flow.indexOf('await openingCashScreen(cs)') > flow.indexOf('subBlockScreen(H)') && flow.indexOf('await openingCashScreen(cs)') < flow.indexOf('await showSubscriptionScreens()'));
T('it is asked once: only when the person joined the shift now (cashAsked:false); a person continuing a shift is not asked again, and Save or Skip ends it', flow.includes('cs.cashAsked===false') && src.includes('const done=()=>{s.cashAsked=true;') && src.includes('id="ocSkip">Skip</button>'));
T('in Simple shifts a person can skip or save a number; text is refused', src.includes("if(raw===''){if(strict){") && src.includes("'Type a number, or press Skip.'"));
T('a reload before the pop-up is answered comes back to it (it is part of the sign-in pages that survive a reload)', src.includes('if(pend.who){SEL_ON=true;afterLoginRoute(') || src.includes('SEL_ON=true;afterLoginRoute(H,pend.who'));
T('a person who joins a shift that somebody else closed opens it again and sees its last count (the shift is one shift for everybody)', login.includes('const gAll=h.shifts.filter(x=>x.bd===h.set.bd&&x.name===lgShift&&!x.virtual)') && login.includes('s.after={closedAt:gLast.closeAt,expected:gLast.expected,counted:gLast.counted') && src.includes('const rp=(s.reopens||[]).slice(-1)[0]||s.after;'));
T('closing a shift closes it for everybody in it (with a warning) and they are signed out', src.includes("peers=(s.grp&&(simpleShifts(H)||!flexNow))?H.shifts.filter(") && src.includes('people are in it and all of them will be signed out.') && src.includes("note:'Closed with the shift by '+user().name"));
T('the others are signed out by themselves within seconds when their shift is closed', src.includes("if(DB.session.shiftId&&!DB.session.noShift&&!curShift()){signOut(true,'Your shift was closed. Sign in to open a new shift.');return}"));
T('signing out and signing in to another shift needs no close (a sign-out leaves the shift open, a new shift record opens for the chosen shift)', src.includes('Your shift stays open until you close it in My Shift'));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
