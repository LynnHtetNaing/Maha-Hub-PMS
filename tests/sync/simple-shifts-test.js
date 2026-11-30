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
T('opening cash is optional (empty is fine, a number is kept, text is refused)', src.includes('Opening cash <small>(optional - your own record)</small>') && src.includes("err.textContent='Opening cash is a number (or leave it empty).'"));
T('there are no more no-shift people at the Maha PMS sign-in (only Maha Booking and the other systems skip the shift)', src.includes("if(lgTargetSys&&lgTargetSys!=='hub'){s={name:'No shift'}") && !src.includes("if(shiftless(u)||(lgTargetSys&&lgTargetSys!=='hub'))"));

/* ---- opening, reopening, cash ---- */
const login = cut("fails=0;H=h;const flexS=ruleOnStrict(h,'flexibleShiftLogin'),simple=simpleShifts(h);", 'writeLiveSession(DB.session);saveDB();enterStaffSystem(h)}}');
T('a closed shift of the same person, shift and business date opens again (same record, a "reopened" mark, the old count cleared)', login.includes('x.bd===h.set.bd&&x.status===\'closed\'') && login.includes("closed.status='open';closed.reopens=(closed.reopens||[]).concat([{at:Date.now()}])") && login.includes("'notCounted'"));
T('only the same business date: after Close Day a new shift opens for the new date (an older closed shift is never touched)', login.includes('x.bd===h.set.bd&&x.status===\'closed\''));
T('the opening cash is the person\'s own record (myOpen): no shared float, no group, nothing the totals read', login.includes('s.myOpen=cashTyped') && login.includes('grp:simple?undefined:(grp.key||undefined)') && !/openCash:cashTyped/.test(login));
T('strict mode keeps its shared float and the "cannot reopen" message', login.includes('if(!simple&&!flexS){') && login.includes('is already closed. The provider must allow it to be opened again.'));
T('the log says when a shift was opened again', login.includes('Opened ${s.name} shift again'));

/* ---- closing, Close Day, reports ---- */
T('closing a shift without a count is allowed (saved as "not counted", never as a difference of 0.00)', src.includes("if(simple&&String($('#csC',el).value).trim()===''){") && src.includes('notCounted:true,note:$(\'#csN\',el).value.trim()}'));
T('the closing float is only asked in strict mode', src.includes("if(cfRaw===''&&!simple){"));
T('the shared shift-float panel is not shown with Simple shifts', src.includes('const sfPanel=flexNow&&!simpleShifts(H)?'));
T('the shift page shows the person\'s own opening cash record', src.includes('Opening cash (my own record)'));
T('Close Day closes shifts left open as "not counted"', src.includes("notCounted:true,note:'Closed by Close Day - not counted'"));
T('Close Day does not wait for other cashiers (the rule is forced off) and flexible Close Day closes the rest', src.includes("if(ruleOn(H,'requireOtherCashiersClosedForCloseDay'))H.shifts.filter") && src.includes("if(ruleOnStrict(H,'flexibleShiftLogin'))H.shifts.filter(x=>x.status==='open'&&!x.virtual).forEach"));
T('reports say "Not counted" and leave those shifts out of the count and difference totals', (src.match(/Not counted/g) || []).length >= 5 && src.includes('s.notCounted?0:+s.counted||0'));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
