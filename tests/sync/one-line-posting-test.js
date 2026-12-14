/* Every payment, advance and deposit is ONE line and no screen explains folios 1-4 or "three lines".
     node tests/sync/one-line-posting-test.js ecosystem/index.html */
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let fails = 0;
const T = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) fails++; };
T('postPayment writes no Folio 4 payoff / payrec pair any more', (() => { const a = src.indexOf('function postPayment('), b = src.indexOf('function retitleAdvanceLines'); const f = src.slice(a, b); return a > 0 && b > a && !/payoff|payrec|folio:4/.test(f) })());
T('old three-line advances are made one line when the data loads', src.includes("filter(l=>(l.deposit||l.adv)&&l.group)"));
T('no note about "A deposit is posted as one line in Folio 1" on New Reservation', !src.includes('A deposit is posted as one line in Folio 1'));
T('the Payment window has no "How this works" info button', !src.includes('id="pyI"') && !src.includes('How this payment works'));
T('no message about Folio 4 or one red receipt line', !src.includes('Folio 4 nets to 0') && !src.includes('Folio 4 is locked') && !src.includes('with one red receipt line') && !src.includes('deposit posted in Folio 1'));
T('Posting Information no longer prints the "Billing setup: default folios" note', !src.includes('Billing setup: default folios'));
T('the Help "Payments" article does not say three lines or Folio 4', !src.includes('is three lines. The red receipt stays in Folio 4'));
T('the Deposit Made Today report reads the one-line deposit', src.includes("(l.kind==='payrec'||l.kind==='pay')&&l.deposit&&!l.refund&&l.bd===p.to"));
process.exit(fails ? 1 : 0);
