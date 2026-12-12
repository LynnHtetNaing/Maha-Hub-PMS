/* The device check: glass box, sign-in logo, six lines for the code, 60 second resend timer, 4-letter email hint.
     node tests/sync/device-check-glass-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
const otp = fs.readFileSync('brand/maha/maha-otp.js', 'utf8');
const fn = fs.readFileSync('supabase/functions/username-auth/index.ts', 'utf8');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('the pop-up has no title bar and uses the sign-in logo', src.includes("cls:'emc-glass'") && src.includes('gateStack(kind)') && src.includes('.modal.emc-glass .mhead{display:none}'));
T('glass look in Light and Dark', src.includes('.modal.emc-glass{background:rgba(247,251,248') && src.includes('html[data-mode=dark] .modal.emc-glass'));
T('the code is six lines (an option of MahaOtp; the other systems keep their boxes)', src.includes('{line:true,onComplete') && otp.includes("opts.line ? ' mo-line' : ''") && otp.includes('.mo-line .mo-row input'));
T('a new code can be asked after 60 seconds', src.includes('let wait=60;') && src.includes("'Send a new passcode ('+wait+'s)'"));
const mask = new Function('email', fn.match(/const maskEmail = [\s\S]*?\n};/)[0].replace('const maskEmail = (email: string): string =>', 'return ((email) =>').replace(/\n};$/, '\n})(email);'));
T('the wording: Identity verification passcode required, passcode email help text, Yes this is me', src.includes('Identity verification passcode required') && src.includes('The passcode email should arrive within a minute or so') && src.includes('Yes, this is me'));
T('the Authenticator code uses the same glass box and lines: the provider card and the admin pop-up in the PMS (CRM and Billing keep their look)', src.includes('.mfa2-card{width:520px;background:rgba(247,251,248,.78)') && src.includes('{line:true,onComplete:()=>$(\'#mfaGo\',m).click()}') && src.includes('glass:true,logoHtml:') && /mam-glass/.test(fs.readFileSync('brand/maha/maha-admin-mfa.js','utf8')));
T('email hint: 4 letters, never more than half the name', mask('lynnhtet@gmail.com') === 'lynn****@gmail.com' && mask('lynn@gmail.com') === 'ly****@gmail.com' && mask('ab@x.com') === 'a****@x.com' && mask('@x.com') === 'your email');
process.exit(fails ? 1 : 0);
