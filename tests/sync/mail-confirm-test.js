/* A Mail button that sends to a guest asks "Send ... to <address>?" first, so a mistaken click sends nothing.
     node tests/sync/mail-confirm-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
const before = (a, b) => src.indexOf(a) > -1 && src.indexOf(b) > src.indexOf(a);
T('the booking confirmation Mail asks first, before anything is sent', before("Send the booking confirmation to '+to+'?", 'const res=await bkpSendMail(B,to,subject);'));
T('the document Mail (invoice, deposit, credit note, receipt...) asks first, before anything is sent', before("Send this '+title+' to '+mail.to+'?", 'const res=await pmsSendDoc(mail.to'));
T('Cancel sends nothing: both stop on a "no" answer', (src.match(/if\(!await dlgConfirm\('Send (the booking confirmation|this )/g) || []).length === 2);
T('the automatic mail a hotel switched on by itself is not asked (it is the hotel\'s own setting)', src.includes('async function autoConfirmMail(B)') && !/autoConfirmMail[\s\S]{0,700}dlgConfirm/.test(src.slice(src.indexOf('async function autoConfirmMail(B)'), src.indexOf('async function autoConfirmMail(B)') + 900)));
process.exit(fails ? 1 : 0);
