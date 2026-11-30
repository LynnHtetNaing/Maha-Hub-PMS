/* The shared interface file (brand/maha/maha-ui.js) and where every system uses it.
     node tests/sync/maha-ui-test.js */
const fs = require('fs'), vm = require('vm');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const code = fs.readFileSync('brand/maha/maha-ui.js', 'utf8');
const stored = [];
const win = { PasswordCredential: function (o) { Object.assign(this, o); } };
const ctx = { window: win, navigator: { credentials: { store: c => { stored.push(c); return Promise.resolve(); } } },
  document: { getElementById: () => null, head: { appendChild() {} }, documentElement: { appendChild() {} }, createElement: () => ({ setAttribute() {}, appendChild() {}, style: {} }) } };
ctx.window.document = ctx.document;
vm.createContext(ctx); vm.runInContext(code, ctx); const UI = ctx.window.MahaUI;
T('the shared file defines MahaUI', !!UI && typeof UI.closeIcon === 'function' && typeof UI.enhanceSignIn === 'function' && typeof UI.offerSavePassword === 'function');
T('the close cross is the same thin 16px cross as in the PMS', UI.closeIcon() === '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>');
T('the eye is crossed out while hidden, open while shown', /M4 4l16 16/.test(UI.icons.eye(false)) && !/M4 4l16 16/.test(UI.icons.eye(true)));
T('person icon for the username, key icon for the password', /circle cx="12" cy="8" r="4"/.test(UI.icons.user) && /circle cx="8" cy="15" r="4"/.test(UI.icons.key));
UI.offerSavePassword('owner', 'secret', true);
T('Remember me ticked: the browser is asked to save the password', stored.length === 1 && stored[0].id === 'owner' && stored[0].password === 'secret');
UI.offerSavePassword('owner', 'secret', false); UI.offerSavePassword('', 'secret', true); UI.offerSavePassword('owner', '', true);
T('not ticked, or nothing typed: nothing is offered', stored.length === 1);
T('the stylesheet sizes the close button 30px round (36px on a phone)', /width:30px!important;height:30px!important/.test(code) && /max-width:700px[^}]*\{[^}]*width:36px!important/.test(code));

const crm = fs.readFileSync('crm/index.html', 'utf8');
T('the CRM loads the shared file', crm.includes('<script src="/brand/maha/maha-ui.js"></script>'));
T('the CRM sign-in uses the shared box (icons, eye, Remember me)', crm.includes("window.MahaUI.enhanceSignIn(el.querySelector('#auF')") && crm.includes("remember: {id: 'auRem', label: 'Remember me', checked: true, before: '#auE'}"));
T('the CRM keeps only the username (when Remember me is ticked) and offers the password to the browser after the sign-in (and the code step) worked', crm.includes("if (rem()) localStorage.setItem('maha.crm.lastUser', u); else localStorage.removeItem('maha.crm.lastUser');") && crm.includes('window.MahaUI.offerSavePassword(u, p, rem())') && crm.includes('window.MahaUI.offerSavePassword(u, p, remember)'));
T('the CRM close buttons (sheet-head data-act=close) take the new size', code.includes('.sheet-head .iconbtn[data-act="close"]'));
const book = fs.readFileSync('book/index.html', 'utf8');
T('the Booking guest page uses the new close button', book.includes('maha-ui.js') && book.includes('id="amenClose" aria-label="Close"><svg viewBox="0 0 16 16"') && code.includes('.amen-modal .amx'));
T('Reach and Connect load the shared file too, so a close button or sign-in added later follows the standard', fs.readFileSync('reach/index.html', 'utf8').includes('maha-ui.js') && fs.readFileSync('connect/index.html', 'utf8').includes('maha-ui.js'));
T('it is in the offline list', fs.readFileSync('sw.js', 'utf8').includes("'/brand/maha/maha-ui.js'"));
const pms = fs.readFileSync('ecosystem/index.html', 'utf8');
T('the Console (provider) sign-in offers the password too, like the hotel sign-in', pms.includes('offerSavePassword(un,pw);const want=lgTargetSys;') && pms.includes('fails=0;offerSavePassword(un,pw);'));
T('the standard is written down for every future system', fs.existsSync('docs/system-ui-standard.md'));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
