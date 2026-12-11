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
T('one Shift line under the password: our own drop-down you must choose from (the real select stays hidden as the place that keeps the value), nothing chosen for the person', src.includes('<div id="shWrap" class="eco-lbl"><span>Shift</span>') && src.includes('<select id="lgShiftSel" class="shdd-native" aria-label="Shift" tabindex="-1" aria-hidden="true"><option value="" disabled selected>Select your shift</option>') && src.includes('id="shBtn" aria-haspopup="listbox"') && src.includes('<ul class="shdd-list" id="shList" role="listbox" hidden></ul>'));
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
T('strict mode keeps its shared float (asked in the pop-up, must match) and the "cannot reopen" message', login.includes('is already closed. The provider must allow it to be opened again.') && src.includes("This does not match the opening float of the '+s.name+' shift") && src.includes('const strict=!simpleShifts(H);'));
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
T('the helper is the one in the page', src.includes("function sh1(n){const d=SHIFT_DEFS.find(x=>x[0]===n);if(d)return d[1];"));
T('notes, titles, headers and tables of a screen show the FULL name (top bar, phone bar, shift page, other open shifts, cash handover, Close Day messages, provider list, pop-ups)', (src.match(/' · '\+esc\(curShift\(\)\.name\)/g) || []).length >= 2 && src.includes('${esc(s.name)} shift · opened') && src.includes('from the ${x.fromShift} shift (${x.fromUser}) to the ${x.toShift} shift') && src.includes('<td>${o.name}</td><td>${fd(o.bd)}') && src.includes("d:'The '+nm+' shift of '") && src.includes('<div class="sp-ocshift">${esc(s.name)} shift &middot; ${fd(s.bd)}</div>') && src.includes('dlgConfirm(`Close the ${s.name} shift?') && src.includes('esc(x.l.shiftName)') && src.includes('Shift No.: <b class="c1">${esc(l.shiftName||\'\')}</b>'));
T('only logs and reports are short: the histories (line, booking, amendments) and the user logs show M / A / N', src.includes('<td>${esc(sh1(h.shift))}</td>') && src.includes('esc(sh1(x.h.shift))') && src.includes("esc(sh1(h.shift||''))") && src.includes("esc(sh1(x.shift||''))"));
T('no short name leaks into a screen title or note (the only sh1 uses are log lines, histories, user logs and reports)', (() => { const body = src.split('\n').filter(l => l.includes('sh1(')); return body.every(l => /log\(|provLog\(|function sh1|hist|<td data-l="Shift">|esc\(sh1\(x\.shift|esc\(sh1\(h\.shift|esc\(sh1\(x\.h\.shift|shiftName|x\.h\.shift|x\.shift\|\||Shift : |Shift: |c:\[fd\(s\.bd\),sh1|c:\[sh1\(x\.name\)|No payment has been taken/.test(l)); })());
T('the log lines use the short name too', src.includes('Opened ${sh1(s.name)} shift again') && src.includes('Closed ${sh1(s.name)} shift (not counted)'));
T('the log lines written for shifts use the letter', src.includes('Closed ${sh1(s.name)} shift (not counted)') && src.includes('Signed in, ${sh1(s.name)} shift') && src.includes("sh1(x.name)+' shift at its expected cash'"));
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

/* ---- no strict log in / log out ---- */
({ h, api } = mk({ nightShiftRestrictedRoles: true }));
T('Simple shifts: anybody may choose any shift (the Night restriction is switched off), and signing out never asks a question', api.ruleOn(h, 'nightShiftRestrictedRoles') === false && src.includes('&&!simpleShifts(H)&&!await dlgConfirm(') && src.includes('nightShiftRestrictedRoles:false};'));

/* ---- the shift period check: a question, never a block ---- */
{const code = cut('const SHIFT_DEFS=', 'const LG_CLOCK=') + cut('function shiftPeriod(', 'function suggestShift(');
 const at = (hh, mi, day) => new Function('tzp', 'dispZone', 'dlgConfirm', code + ';return {shiftFitsNow,shiftPeriod}')(() => ({ y: '2026', m: '11', d: String(day || 28), h: String(hh).padStart(2, '0'), mi: String(mi).padStart(2, '0') }), () => 'Asia/Bangkok', async () => true);
 const F = (hh, mi, name, h) => at(hh, mi).shiftFitsNow(h || null, name);
 T('standard periods: Morning 06:00-14:00, Afternoon 14:00-22:00, Night 22:00-06:00', (() => { const p = at(0, 0).shiftPeriod; return p(null, 'Morning').from === '06:00' && p(null, 'Morning').to === '14:00' && p(null, 'Afternoon').from === '14:00' && p(null, 'Afternoon').to === '22:00' && p(null, 'Night').from === '22:00' && p(null, 'Night').to === '06:00'; })());
 T('Morning fits from 06:00 up to (not including) 14:00', !F(5, 59, 'Morning') && F(6, 0, 'Morning') && F(13, 59, 'Morning') && !F(14, 0, 'Morning'));
 T('Afternoon fits from 14:00 up to (not including) 22:00', !F(13, 59, 'Afternoon') && F(14, 0, 'Afternoon') && F(21, 59, 'Afternoon') && !F(22, 0, 'Afternoon'));
 T('Night crosses midnight: fits from 22:00 and until 06:00', F(22, 0, 'Night') && F(23, 59, 'Night') && F(0, 0, 'Night') && F(5, 59, 'Night') && !F(6, 0, 'Night') && !F(12, 0, 'Night') && !F(21, 59, 'Night'));
 T('the hotel own shift list (the same list the Roster uses) decides the periods when it has one', (() => { const h = { shiftCodes: [{ code: 'M', name: 'Morning', from: '07:00', to: '15:00' }] }; return at(0, 0).shiftPeriod(h, 'Morning').from === '07:00' && !F(6, 30, 'Morning', h) && F(7, 0, 'Morning', h) && at(0, 0).shiftPeriod(h, 'Afternoon').from === '14:00'; })());
 T('a name that is not a shift never asks', F(3, 0, 'Provider'));}
T('outside the period the person is asked to check: a rounded card that shows what was chosen (shift, letter, period) next to the time now, and asks "Is this the shift you want to open?"', src.includes('function shiftAsk(name,p,t,code){') && src.includes('<small>You chose</small>') && src.includes('<small>Time now</small>') && src.includes('Is this the shift you want to open?') && src.includes('Choose again') && src.includes('Yes, open ${esc(name)}') && src.includes('const ok=!!(await shiftAsk(name,p,t,cc))'));
T('it is only a question: Confirm goes on, so a past shift can be opened again to fix something; it is asked after the password (the hotel is known), at every sign-in (also when the shift is already open, with an on/off rule), and nothing blocks by time', src.includes('if(!await shiftCheckOk(h,lgShift)){') && src.includes('async function staffEnter(h,u){') && src.includes("async function shiftCheckOk(h,name){_shiftWrong=null;if(!ruleOn(h,'shiftTimeAlert'))return true;if(shiftFitsNow(h,name))return true;"));
T('Shifts & Close day page: one page and one Save per hotel (shift switch, periods, alert rule, close by a person or automatic with time and report-only/live), also reachable inside the hotel Backend',src.includes("pageHead('Shifts & Close day')")&&src.includes('set.shiftSignIn=st.on;set.closeDay={mode:st.auto?')&&src.includes('set.rules.shiftTimeAlert=!!st.alert;')&&src.includes('id="scSave"')&&!src.includes('Leave the hotel first. Shifts are set from the provider console'));
T('Provider console: a Shifts page for one hotel (times of Morning/Afternoon/Night and extra shifts), in the hotel workspace menu',src.includes("VIEWS['prov.shifts']=el=>")&&src.includes("['Shifts & Close day','prov.shifts']")&&src.includes('h.shiftCodes=rows.map('));
T('the sign-in Shift list adds the hotel\'s own extra shifts, and the Check your shift question uses their code and time',src.includes('const extraShifts=h=>')&&src.includes("option[data-x]")&&src.includes('async function shiftCheckOk(h,name){')&&src.includes('shiftAsk(name,p,t,cc)'));
T('the sign-in list shows the hotel\'s own period for each shift once the hotel is known', src.includes('shiftLabel(d,f?shiftPeriod(f.h,d[0]):null,'));

/* ---- real operation: the night person goes on as Morning after the Close Day ---- */
{const code = cut('const SHIFT_DEFS=', 'const LG_CLOCK=') + cut('function shiftPeriod(', 'function suggestShift(');
 const mk2 = (hh, mi, day) => new Function('tzp', 'dispZone', 'dlgConfirm', code + ';return shiftFitsNow')(() => ({ y: '2026', m: '11', d: String(day), h: String(hh).padStart(2, '0'), mi: String(mi).padStart(2, '0') }), () => 'Asia/Bangkok', async () => true);
 const hb = bd => ({ set: { bd } });
 T('Close Day done in the early hours (business date = today): Morning is expected before 06:00 (no question)', mk2(4, 30, 28)(hb('2026-11-28'), 'Morning') === true);
 T('Close Day not done yet (business date is still yesterday): Morning before 06:00 is a wrong shift, so it asks', mk2(4, 30, 28)(hb('2026-11-27'), 'Morning') === false);
 T('Close Day done before midnight (business date already past today): Morning is expected (no question)', mk2(23, 40, 27)(hb('2026-11-28'), 'Morning') === true);
 T('the normal afternoon: Morning at 15:00 with the business date of today still asks (Morning staff go on as Afternoon)', mk2(15, 0, 28)(hb('2026-11-28'), 'Morning') === false);
 T('this allowance is for Morning only: Afternoon at 04:30 after the Close Day still asks', mk2(4, 30, 28)(hb('2026-11-28'), 'Afternoon') === false);
 T('Morning and Afternoon close around 13:00-14:00 and 21:00-22:00; what is left is done as the next shift (Afternoon from 14:00, Night from 22:00)', mk2(13, 30, 28)(hb('2026-11-28'), 'Morning') === true && mk2(14, 10, 28)(hb('2026-11-28'), 'Afternoon') === true && mk2(22, 10, 28)(hb('2026-11-28'), 'Night') === true);}

/* ---- Night shift after the Close Day (the wider rule) ---- */
T('the rule is on for every hotel and the provider can switch it off for a hotel', /blockNightAfterCloseDay:true,/.test(cut('const DEFAULT_RULES={', '};')) && src.includes("{k:'blockNightAfterCloseDay',title:'Night shift after Close Day'"));
{const code = cut('const SHIFT_DEFS=', 'const LG_CLOCK=') + cut('function shiftPeriod(', 'function suggestShift(');
 const NB = (hh, mi, day, bd, shifts) => new Function('tzp', 'dispZone', 'dlgConfirm', code + ';return nightBlockedNow')(() => ({ y: '2026', m: '11', d: String(day).padStart(2, '0'), h: String(hh).padStart(2, '0'), mi: String(mi).padStart(2, '0') }), () => 'Asia/Bangkok', async () => true)({ set: { bd }, shifts: shifts || [] });
 T('normal evening: 22:30 on the business date, Night opens', NB(22, 30, 28, '2026-11-28') === false);
 T('the night is still running after midnight (Close Day not done, business date is yesterday): Night opens', NB(1, 0, 29, '2026-11-28') === false);
 T('Close Day done at 02:00 (business date is today): Night is blocked, also at 04:00 and at 10:00', NB(2, 0, 29, '2026-11-29') === true && NB(4, 0, 29, '2026-11-29') === true && NB(10, 0, 29, '2026-11-29') === true);
 T('Close Day done before midnight (business date is already past today): Night is blocked even after 22:00', NB(23, 40, 28, '2026-11-29') === true);
 T('once an Afternoon shift of that date is open, Night may open (even before 22:00)', NB(19, 0, 29, '2026-11-29', [{ bd: '2026-11-29', name: 'Afternoon', status: 'open' }]) === false);
 T('an Afternoon shift of an older date does not count', NB(10, 0, 29, '2026-11-29', [{ bd: '2026-11-28', name: 'Afternoon', status: 'closed' }]) === true);
 T('a hotel without an Afternoon shift: Night opens when the clock reaches 22:00', NB(21, 59, 29, '2026-11-29') === true && NB(22, 0, 29, '2026-11-29') === false);
 T('no hotel or no business date: nothing is blocked', NB(10, 0, 29, '') === false);}
T('a blocked Night is greyed out in the sign-in list where the hotel is known, and refused after the password with a plain message', src.includes("ruleOn(f.h,'blockNightAfterCloseDay')&&nightBlockedNow(f.h)") && src.includes("if(!s&&lgShift==='Night'&&ruleOn(h,'blockNightAfterCloseDay')&&nightBlockedNow(h)){") && src.includes('opens when the Afternoon shift is open, or from 22:00. Sign in as Morning until then.'));

T('the list that opens when a shift is picked follows Light and Dark (the browser draws it, so color-scheme is set, and the option colours too)', src.includes('cursor:pointer;font-family:inherit;color-scheme:light}') && src.includes('.eco-shell.eco-dk .eco-field select{color:#eef2f4;color-scheme:dark}') && src.includes('.eco-shell.eco-dk .eco-field select option{background:#22262a;color:#eef2f4}') && src.includes('.selpg.dark select,.selpg.dark option{color-scheme:dark}'));

T('the Opening Shift Cash box (and the Warning pages) sit high on the page: the lift wins over the fixed spacing block in the head (which has !important)', src.includes('html .selpg.sp-expbg .sp-body{margin:auto!important;padding:0 0 200px!important;background:none!important;box-shadow:none!important}') && src.includes('.selpg .sp-body{\n  width:min(1000px,100% - 36px)!important;'));

T('the shift question has all its corners round (22px, clipped), a band, two clear buttons, Escape or a click outside = Choose again, Light and Dark', src.includes('.shq{width:min(470px,100%);background:#fff;color:#1f2d36;border-radius:22px;overflow:hidden;') && src.includes('.shq-dk .shq{background:#22262a;') && src.includes("if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done(false)}") && src.includes("w.addEventListener('mousedown',e=>{if(e.target===w)done(false)})") && src.includes("w.className='shq-wrap'+(lgDark()?' shq-dk':'')"));
T('the Opening Shift Cash box is long enough for one-line sentences, with the shift and date as one line in the middle and the explanation under it', src.includes('.selpg .sp-exp.cash{max-width:680px!important}.selpg .sp-exp.cash h2{white-space:nowrap}') && src.includes('<div class="sp-ocshift">${esc(s.name)} shift &middot; ${fd(s.bd)}</div>') && src.includes('Your opening cash is saved with your own shift.<br>Press Save to keep it, or Skip to go in without it.') && src.includes('Type the amount you counted. It must match the opening float of this shift.'));

{const a = src.indexOf('<style id="maha-shift-ask">'), b = src.indexOf('</style>', a), css = src.slice(a, b);
 T('the shift question uses the system colours (mint, green, teal), no yellow, in Light and in Dark', a > 0 && !/#fff4d6|#ffe6a8|#8a5200|#b26a00|#fff6dc|#f1d48a|#ffd98a|#ffcf6b|#4b3a10|#3a2d0b|#3a3014/i.test(css) && css.includes('.shq-top{display:flex;gap:14px;align-items:center;padding:20px 24px;background:linear-gradient(135deg,#e4f5ec,#cfeadf);color:#0b5a43}') && css.includes('.shq-dk .shq-top{background:linear-gradient(135deg,#17372d,#122b23);color:#9fe0c6}') && css.includes('.shq-card.now{background:#e7f6f3;border-color:#b9e0d8}') && css.includes('.shq-dk .shq-card.now{background:#1a332d;border-color:#2a5548}'));}

/* ---- the Shift list is our own (the browser's own list ignores Dark) ---- */
{const a = src.indexOf('<style id="maha-shift-ask">'), b = src.indexOf('</style>', a), css = src.slice(a, b);
 T('the list is dark in Dark (own background, text, selected and disabled rows) and white only in Light', css.includes('.shdd-list{position:absolute;') && css.includes('background:#fff;border:1px solid #d9e3de;border-radius:14px') && css.includes('.eco-shell.eco-dk .shdd-list{background:#22262a;border-color:#3a4147;') && css.includes('.eco-shell.eco-dk .shdd-list li{color:#e6ecef}') && css.includes('.eco-shell.eco-dk .shdd-list li[aria-selected="true"]{background:#17372d;color:#9fe0c6}'));
 T('the list button beats the general ".eco-field button" rule, and its placeholder class does not clash with the panel-header class "ph"', css.includes('.eco-field .shdd-btn{flex:1;display:flex;') && css.includes('.shdd-lbl.shph{') && css.includes('.shdd-list li.shph{') && !/\.shdd[^{]*\.ph[{ ,:]/.test(css) && !/classList\.(toggle|contains)\('ph'/.test(src));}
T('choosing: a click on a row sets the value and says change; disabled rows and the placeholder cannot be chosen; Escape or a click outside closes; arrows + Enter work', src.includes("function shddPick(li){const sel=$('#lgShiftSel');if(!sel||!li||li.classList.contains('shph')||li.classList.contains('dis'))return;sel.value=li.dataset.v;sel.dispatchEvent(new Event('change'));") && src.includes("if(e.key==='Escape'){if(open){e.preventDefault();shddClose()}return}") && src.includes("if(!e.target.closest||!e.target.closest('.shdd'))shddClose()") && src.includes("if(e.key==='ArrowDown'||e.key==='ArrowUp'){") && src.includes("if(e.key==='Enter'||e.key===' '){"));
T('the label always follows the value (setShift and the list painting both repaint it)', src.includes("sel.value='')shddSync()};") || src.includes("lgShift=null;sel.value=''}shddSync()};") ) ;
T('setShift repaints the label too', src.includes("if(sel)sel.value=v||'';shddSync();try{hint()}catch(e){}"));

/* ---- a username / password filled in by the browser keeps the page's colours ---- */
{const a = src.indexOf('<style id="maha-autofill">'), b = src.indexOf('</style>', a), css = src.slice(a, b);
 T('Dark: a filled-in box stays dark (no pale blue / white from the browser), with light text', a > 0 && css.includes('.eco-shell.eco-dk .eco-field input:-webkit-autofill') && css.includes('.eco-shell.eco-dk .eco-field input:autofill') && css.includes('0 0 0 1000px #2b3035 inset!important') && css.includes('-webkit-text-fill-color:#eef2f4!important') && css.includes('html[data-mode=dark] .idlelock .eco-field input:-webkit-autofill'));
 T('Light: a filled-in box keeps the cream of the sign-in box with dark text (also on the lock screen)', css.includes('.eco-shell:not(.eco-dk) .eco-field input:-webkit-autofill') && css.includes('0 0 0 1000px #f7f2ea inset!important') && css.includes('-webkit-text-fill-color:#1f2d36!important') && css.includes('.idlelock .eco-field input:-webkit-autofill'));
 T('the browser colour never flashes (a very long colour transition)', css.includes('transition:background-color 99999s ease-out 0s!important'));
 const ui = fs.readFileSync('brand/maha/maha-ui.js', 'utf8');
 T('the shared interface file does the same for every other system (the CRM box, the shared sign-in fields); a dark system sets --mu-field-bg and --mu-field-ink', ui.includes('.mu-field input:-webkit-autofill') && ui.includes('.au-box input:-webkit-autofill') && ui.includes('var(--mu-field-bg,#fff)') && ui.includes('var(--mu-field-ink,#1a272f)') && fs.readFileSync('docs/system-ui-standard.md', 'utf8').includes('--mu-field-bg'));}

/* ---- Light first, a Dark choice only for this page view ---- */
{const code = src.slice(src.indexOf("var PRE_MODE='light';"), src.indexOf('function lgDark(){'));
 const m = new Function(code + ';return {preMode,setPreMode,get:()=>PRE_MODE,reset:()=>{PRE_MODE=\'light\'}}')();
 T('the pages before a system start Light (a new page view has no choice stored)', m.preMode() === 'light');
 m.setPreMode('dark'); T('a manual switch to Dark is kept while the person stays in this page view', m.preMode() === 'dark');
 m.setPreMode('light'); T('and back to Light the same way', m.preMode() === 'light');
 m.setPreMode('dark'); m.setPreMode('banana'); T('anything else is Light', m.preMode() === 'light');
 T('nothing is stored anywhere (a refresh or a new tab starts Light), and a sign-out starts the next sign-in Light', !src.includes('maha.pre.mode') && src.includes("clearPending();PRE_MODE='light';"));
 T('the very first loading screen is Light unless a person is signed in (then it follows the system\'s own mode)', src.includes("d=!!r&&localStorage.getItem('maha.pref.mode')==='dark'"));
 T('the sign-in page, the chooser and the other pages show Dark only when the person switched it (the shell class follows the same choice as the button)', src.includes("${pmsOn?' pms-sign':lgDark()?' eco-dk':''}") && src.includes("b.innerHTML=lgDark()?'☀ Light':'☾ Dark'") && src.includes("sh.classList.toggle('eco-dk',lgDark())"));}

/* ---- Morning first after the Close Day ---- */
T('the rule is on for every hotel and the provider can switch it off for a hotel (for example one without a Morning shift)', /morningFirstAfterCloseDay:true,/.test(cut('const DEFAULT_RULES={', '};')) && src.includes("{k:'morningFirstAfterCloseDay',title:'Morning first after Close Day'"));
{const code = cut('const SHIFT_DEFS=', 'const LG_CLOCK=') + cut('function shiftPeriod(', 'function suggestShift(');
 const L = new Function('tzp', 'dispZone', 'dlgConfirm', code + ';return morningFirstLocked')(() => ({}), () => '', async () => true);
 const hh = (shifts, audits, bd) => ({ set: { bd: bd || '2026-11-30' }, shifts: shifts || [], audits: audits === undefined ? [{ date: '2026-11-29' }] : audits });
 T('after a Close Day and before any Morning shift of the new date: Morning is the only shift (locked)', L(hh([])) === true);
 T('once a Morning shift of the date exists (open or closed) the lock ends', L(hh([{ bd: '2026-11-30', name: 'Morning', status: 'open' }])) === false && L(hh([{ bd: '2026-11-30', name: 'Morning', status: 'closed' }])) === false);
 T('a Morning shift of an older date does not end it; an Afternoon or Night shift of the date does not either', L(hh([{ bd: '2026-11-29', name: 'Morning', status: 'closed' }])) === true && L(hh([{ bd: '2026-11-30', name: 'Afternoon', status: 'open' }])) === true);
 T('a hotel that never ran a Close Day (its first day) is not locked', L(hh([], [])) === false);
 T('no clock is used: the lock does not depend on the time of day', !/tzp|dispZone/.test(cut('function morningFirstLocked(h){', 'function nightBlockedNow(h){')));
 T('a pretend (virtual) shift does not count as the Morning shift', L(hh([{ bd: '2026-11-30', name: 'Morning', status: 'open', virtual: true }])) === true);}
T('the sign-in list: Morning is chosen for the person, the others are greyed, a short line says why', src.includes("mf=!!(f&&ruleOn(f.h,'morningFirstAfterCloseDay')&&morningFirstLocked(f.h))") && src.includes("o.disabled=(mf&&d[0]!=='Morning')||") && src.includes("if(mf)lgShift='Morning';") && src.includes("'Close Day was done. Sign in as Morning first.'") && src.includes('<small class="shdd-note" id="shNote" hidden></small>'));
T('after the password (hotel not known before) another shift is refused with a plain message', src.includes("if(!s&&lgShift!=='Morning'&&ruleOn(h,'morningFirstAfterCloseDay')&&morningFirstLocked(h)){") && src.includes("is Morning. Sign in as Morning first.'"));
T('when Morning is the only shift allowed there is no "outside its time" question', src.includes("if(name==='Morning'&&ruleOn(h,'morningFirstAfterCloseDay')&&morningFirstLocked(h))return true;"));

/* ---- Close Day / Post room countdown and the strict warning ---- */
T('Post room and Close Day each wait for a 30-second countdown with Stop and Pause before they start', src.includes('const CD_COUNT=30,') && src.includes("if(!await cdCountdown('Post room'))return;const n=postRoom();") && src.includes("if(!await cdCountdown('Close Day'))return;runCloseDay()") && src.includes('id="cdcdStop"') && src.includes('id="cdcdPause"'));
T('the countdown lists the other people still signed in, and Escape stops it', src.includes("'Still signed in: '") && src.includes("e.key==='Escape'"));
T('one small marker (set.cdWarn) is saved when the countdown starts, and removed when it is stopped or the run ends', src.includes("cdWarnSet(what,'starting');") && src.includes("if(!ok){cdWarnSet(what,'off');") && src.includes("cdWarnSet('Close Day','done')") && src.includes("cdWarnSet('Post room','off')") && src.includes("if(failMsg)cdWarnSet('Close Day','off');"));
T('the warning has no button and no close: keys are blocked while it shows, and it is above every other pop-up', cut('function cdWarnWatch(){', 'setInterval(cdWarnWatch,1000);').includes("e.preventDefault();e.stopPropagation()") && !/<button/.test(cut("w.innerHTML='<div class=\"shq\"><div class=\"shq-top\"><span class=\"shq-ic\">'+LG_CLOCK", "document.body.appendChild(w);CDW.el=w;")) && src.includes('.cdw{z-index:99999}'));
T('the starting device never shows the warning to itself', src.includes('m.dev===CD_DEV'));
T('it ends by itself: 5 minutes after first seen, 1 minute after done, and a marker older than 15 minutes is ignored', src.includes('now-CDW.seen>5*60000') && src.includes('now-CDW.doneAt>60000') && src.includes('>15*60000'));
T('a device that signs in after Close Day does not see an old warning (done shows only on a device that already had it)', src.includes("if(m.state==='done'){if(!CDW.el)return;"));
T('the warning text: starter in bold, business date from-to, sign-out and Morning Shift lines, moving dots', src.includes("Started by: '+esc(") && src.includes('Business Date from') && src.includes('You will be signed out automatically once it is done.') && src.includes('Sign in again as Morning Shift for Business Date') && src.includes('cdw-dots') && src.includes('font-weight:800;font-size:14px;margin-bottom:12px'));
T('the warning has a Dark look', src.includes('.shq-dk .cdw-pill{') && src.includes('.shq-dk .cdw-dots span{') && src.includes("CDW.el.classList.toggle('shq-dk',dk)"));
T('the Close Day note on the sign-in is red in Light and a soft coral in Dark (easy to see)', src.includes('.shdd-note{display:block;margin-top:6px;color:#b42318;') && src.includes('.eco-shell.eco-dk .shdd-note{color:#ff9f8f}'));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
